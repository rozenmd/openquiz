import type { ClientMessage, ErrorCode, RoomView, ServerMessage } from '@openquiz/shared'
import {
  ROOM_TERMINAL_CLOSE_CODE,
  ErrorCodeSchema,
  apiPaths,
  encodeClientMessage,
  generatePlayerToken,
  parseServerMessage,
} from '@openquiz/shared'
import { Schema } from 'effect'

/**
 * Typed browser client for a room's WebSocket.
 *
 * The browser connects to the web origin (`/rooms/:code/ws?role=...`); the web
 * Worker proxies the upgrade to the API, which forwards it to the room Durable
 * Object. The server pushes full views, so the client only decodes and stores
 * the latest one. Reconnects use exponential backoff.
 *
 * A player generates its `playerToken` before the first join and keeps it for
 * the life of the connection. Until a view confirms the seat, every reconnect
 * retries `player.join` with the same token, so a dropped first view does not
 * strand a reserved nickname. Once a view arrived, reconnects send
 * `player.rejoin`.
 */

export type RoomRole = 'host' | 'player'

export type RoomConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'open'
  | 'reconnecting'
  | 'closed'
  | 'terminal'

export interface RoomConnectionError {
  readonly code: ErrorCode
  readonly message: string
}

export type RoomConnectionEvent =
  | { readonly type: 'status'; readonly status: RoomConnectionStatus }
  | { readonly type: 'view'; readonly view: RoomView }
  | { readonly type: 'error'; readonly code: ErrorCode; readonly message: string }

/** The subset of `WebSocket` the client needs, so tests can provide a fake. */
export interface RoomSocket {
  send(data: string): void
  close(): void
  onOpen(listener: () => void): void
  onMessage(listener: (data: string) => void): void
  onClose(listener: (code?: number, reason?: string) => void): void
  onError(listener: () => void): void
}

export interface RoomConnection {
  readonly joinCode: string
  readonly role: RoomRole
  readonly status: RoomConnectionStatus
  readonly view: RoomView | null
  readonly error: RoomConnectionError | null
  connect(): void
  disconnect(): void
  /** Sends `player.join`; the room keeps the seat under this connection's token. */
  join(nickname: string): void
  send(message: ClientMessage): boolean
  subscribe(listener: (event: RoomConnectionEvent) => void): () => void
}

export interface RoomConnectionOptions {
  readonly joinCode: string
  readonly role: RoomRole
  /** Override for tests or for pointing at an API origin directly. */
  readonly socketUrl?: string
  readonly createSocket?: (url: string) => RoomSocket
  /**
   * Token used for the first join; defaults to `generatePlayerToken()`. A
   * page that reloads can seed the saved token here and then send
   * `player.rejoin` through `send()`. Once a player view arrives, the token in
   * that view is authoritative for reconnects.
   */
  readonly playerToken?: string
}

const RECONNECT_BASE_MS = 500
const RECONNECT_MAX_MS = 10_000

function createBrowserSocket(url: string): RoomSocket {
  const socket = new WebSocket(url)
  return {
    send: (data) => {
      socket.send(data)
    },
    close: () => {
      socket.close()
    },
    onOpen: (listener) => {
      socket.addEventListener('open', () => {
        listener()
      })
    },
    onMessage: (listener) => {
      socket.addEventListener('message', (event) => {
        listener(typeof event.data === 'string' ? event.data : '')
      })
    },
    onClose: (listener) => {
      socket.addEventListener('close', (event) => {
        listener(event.code, event.reason)
      })
    },
    onError: (listener) => {
      socket.addEventListener('error', () => {
        listener()
      })
    },
  }
}

/** Same-origin WebSocket URL for a room, which the web Worker proxies. */
export function defaultSocketUrl(joinCode: string, role: RoomRole): string {
  const base = typeof location === 'undefined' ? 'http://localhost' : location.origin
  const url = new URL(apiPaths.roomSocket(joinCode), base)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('role', role)
  return url.toString()
}

/** Capture the phase from the rendered view. Never replace an existing guard with a newer view. */
export function guardAdvance(message: ClientMessage, view: RoomView | null): ClientMessage {
  if (
    message.type !== 'host.advance' ||
    message.expected !== undefined ||
    view?.role !== 'host' ||
    view.phase === 'lobby' ||
    view.phase === 'final'
  ) {
    return message
  }
  const questionIndex = view.phase === 'leaderboard' ? view.questionNumber - 1 : view.question.index
  return { ...message, expected: { phase: view.phase, questionIndex } }
}

export function createRoomConnection(options: RoomConnectionOptions): RoomConnection {
  const { joinCode, role } = options
  const createSocket = options.createSocket ?? createBrowserSocket
  const socketUrl = options.socketUrl ?? defaultSocketUrl(joinCode, role)
  // Token used to retry an unconfirmed join; the view's token (which can come
  // from a manual `player.rejoin` with a saved token) is authoritative once a
  // seat is confirmed.
  const joinToken = options.playerToken ?? generatePlayerToken()

  const listeners = new Set<(event: RoomConnectionEvent) => void>()
  let socket: RoomSocket | null = null
  let status: RoomConnectionStatus = 'idle'
  let view: RoomView | null = null
  let error: RoomConnectionError | null = null
  let requestedNickname: string | undefined
  let seatToken: string | undefined
  let reconnectAttempt = 0
  let closedByUser = false
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  function emit(event: RoomConnectionEvent): void {
    for (const listener of listeners) {
      listener(event)
    }
  }

  function setStatus(next: RoomConnectionStatus): void {
    status = next
    emit({ type: 'status', status: next })
  }

  function handleServerMessage(message: ServerMessage): void {
    if (message.type === 'error') {
      error = { code: message.code, message: message.message }
      emit({ type: 'error', ...error })
      return
    }
    error = null
    view = message.view
    // The room's view carries the token bound to the seat. Adopt it so a
    // caller that rejoined through `send()` with a saved token keeps working
    // across reconnects.
    if (message.view.role === 'player') {
      seatToken = message.view.playerToken
    }
    emit({ type: 'view', view: message.view })
  }

  function scheduleReconnect(): void {
    reconnectAttempt += 1
    setStatus('reconnecting')
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** (reconnectAttempt - 1), RECONNECT_MAX_MS)
    reconnectTimer = globalThis.setTimeout(() => {
      reconnectTimer = null
      open()
    }, delay)
  }

  function open(): void {
    closedByUser = false
    setStatus('connecting')

    // Retire any previous socket before installing the new one. Its late
    // events are ignored by the `isCurrent` checks below.
    const previous = socket
    socket = null
    previous?.close()

    const nextSocket = createSocket(socketUrl)
    socket = nextSocket
    const isCurrent = () => socket === nextSocket

    nextSocket.onOpen(() => {
      if (!isCurrent()) {
        return
      }
      reconnectAttempt = 0
      setStatus('open')

      if (role === 'host') {
        send({ type: 'host.join' })
        return
      }
      if (seatToken !== undefined) {
        send({ type: 'player.rejoin', playerToken: seatToken })
        return
      }
      if (requestedNickname !== undefined) {
        send({ type: 'player.join', nickname: requestedNickname, playerToken: joinToken })
      }
    })

    nextSocket.onMessage((data) => {
      if (!isCurrent()) {
        return
      }
      const parsed = parseServerMessage(data)
      if (!parsed.ok) {
        handleServerMessage({ type: 'error', code: 'invalid_message', message: parsed.message })
        return
      }
      handleServerMessage(parsed.value)
    })

    nextSocket.onClose((code, reason) => {
      if (!isCurrent()) {
        return
      }
      socket = null
      if (code === ROOM_TERMINAL_CLOSE_CODE) {
        // Normally the preceding error frame supplies the human-readable message.
        const cause = Schema.is(ErrorCodeSchema)(reason) ? reason : (error?.code ?? 'internal')
        if (error?.code !== cause) {
          handleServerMessage({
            type: 'error',
            code: cause,
            message: 'The room closed this connection.',
          })
        }
        setStatus('terminal')
        return
      }
      if (closedByUser) {
        setStatus('closed')
        return
      }
      scheduleReconnect()
    })

    // A close event always follows an error, so reconnection is handled there.
    nextSocket.onError(() => undefined)
  }

  function send(message: ClientMessage): boolean {
    if (socket === null || status !== 'open') {
      return false
    }
    socket.send(encodeClientMessage(guardAdvance(message, view)))
    return true
  }

  return {
    joinCode,
    role,
    get status() {
      return status
    },
    get error() {
      return error
    },
    get view() {
      return view
    },
    connect() {
      if (status === 'idle' || status === 'closed') {
        open()
      }
    },
    disconnect() {
      closedByUser = true
      if (reconnectTimer !== null) {
        globalThis.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      const current = socket
      socket = null
      current?.close()
      setStatus('closed')
    },
    join(nickname) {
      requestedNickname = nickname
      send({ type: 'player.join', nickname, playerToken: joinToken })
    },
    send,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
