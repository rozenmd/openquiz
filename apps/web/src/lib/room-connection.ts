import type { ClientMessage, ErrorCode, RoomView, ServerMessage } from '@openquiz/shared'
import { apiPaths, encodeClientMessage, parseServerMessage } from '@openquiz/shared'

/**
 * Typed browser client for a room's WebSocket.
 *
 * The browser connects to the web origin (`/rooms/:code/ws?role=...`); the web
 * Worker proxies the upgrade to the API, which forwards it to the room Durable
 * Object. The server pushes full views, so the client only decodes and stores
 * the latest one. Reconnects use exponential backoff, and a player rejoins
 * with the token from their last view.
 */

export type RoomRole = 'host' | 'player'

export type RoomConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'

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
  onClose(listener: () => void): void
  onError(listener: () => void): void
}

export interface RoomConnection {
  readonly joinCode: string
  readonly role: RoomRole
  readonly status: RoomConnectionStatus
  readonly view: RoomView | null
  connect(): void
  disconnect(): void
  /** Sends `player.join`; the room hands out a token in the reply view. */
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
      socket.addEventListener('close', () => {
        listener()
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

export function createRoomConnection(options: RoomConnectionOptions): RoomConnection {
  const { joinCode, role } = options
  const createSocket = options.createSocket ?? createBrowserSocket
  const socketUrl = options.socketUrl ?? defaultSocketUrl(joinCode, role)

  const listeners = new Set<(event: RoomConnectionEvent) => void>()
  let socket: RoomSocket | null = null
  let status: RoomConnectionStatus = 'idle'
  let view: RoomView | null = null
  let playerToken: string | undefined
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
      emit({ type: 'error', code: message.code, message: message.message })
      return
    }
    view = message.view
    if (message.view.role === 'player') {
      playerToken = message.view.playerToken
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

    const nextSocket = createSocket(socketUrl)
    socket = nextSocket

    nextSocket.onOpen(() => {
      reconnectAttempt = 0
      setStatus('open')
      if (role === 'host') {
        send({ type: 'host.join' })
      } else if (playerToken !== undefined) {
        send({ type: 'player.rejoin', playerToken })
      }
    })

    nextSocket.onMessage((data) => {
      const parsed = parseServerMessage(data)
      if (!parsed.ok) {
        emit({ type: 'error', code: 'invalid_message', message: parsed.message })
        return
      }
      handleServerMessage(parsed.value)
    })

    nextSocket.onClose(() => {
      if (socket === nextSocket) {
        socket = null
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
    socket.send(encodeClientMessage(message))
    return true
  }

  return {
    joinCode,
    role,
    get status() {
      return status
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
      socket?.close()
      socket = null
      setStatus('closed')
    },
    join(nickname) {
      send({ type: 'player.join', nickname })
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
