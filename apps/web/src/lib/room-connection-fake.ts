import type { ClientMessage, ErrorCode, RoomView, ServerMessage } from '@openquiz/shared'
import { guardAdvance } from './room-connection'
import type {
  RoomConnection,
  RoomConnectionError,
  RoomConnectionEvent,
  RoomConnectionStatus,
  RoomRole,
} from './room-connection'

/**
 * Scripted implementation of `RoomConnection` for UI tests and for building
 * screens before the room engine handles a phase. It never opens a socket:
 * tests call `emit` (a raw server message) or `serverView` / `fail`, and read
 * `sent` to assert what the UI would have sent.
 */
export interface FakeRoomConnection extends RoomConnection {
  readonly playerToken: string
  readonly sent: ReadonlyArray<ClientMessage>
  /** Delivers a server frame exactly as the real client would receive it. */
  emit(message: ServerMessage): void
  /** Delivers a view frame. */
  serverView(view: RoomView): void
  /** Delivers a typed error frame. */
  fail(code: ErrorCode, message: string): void
  /** Delivers the error frame followed by a terminal close. */
  terminate(code: ErrorCode, message: string): void
}

export interface FakeRoomConnectionOptions {
  readonly joinCode?: string
  readonly role?: RoomRole
  readonly initialView?: RoomView
  /** Override for deterministic assertions; defaults to a fixed fake token. */
  readonly playerToken?: string
}

const DEFAULT_FAKE_TOKEN = 'f'.repeat(64)

export function createFakeRoomConnection(
  options: FakeRoomConnectionOptions = {},
): FakeRoomConnection {
  const joinCode = options.joinCode ?? '123456'
  const role = options.role ?? 'player'
  const playerToken = options.playerToken ?? DEFAULT_FAKE_TOKEN
  const listeners = new Set<(event: RoomConnectionEvent) => void>()
  const sent: Array<ClientMessage> = []
  let status: RoomConnectionStatus = 'idle'
  let error: RoomConnectionError | null = null
  let view: RoomView | null = options.initialView ?? null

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
    emit({ type: 'view', view: message.view })
  }

  return {
    joinCode,
    role,
    playerToken,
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
      if (status !== 'terminal') {
        setStatus('open')
      }
    },
    disconnect() {
      setStatus('closed')
    },
    join(nickname) {
      if (status !== 'open') {
        return
      }
      sent.push({ type: 'player.join', nickname, playerToken })
    },
    send(message) {
      if (status !== 'open') {
        return false
      }
      sent.push(guardAdvance(message, view))
      return true
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    sent,
    emit(message) {
      handleServerMessage(message)
    },
    serverView(nextView) {
      handleServerMessage({ type: 'view', joinCode, view: nextView })
    },
    terminate(code, message) {
      handleServerMessage({ type: 'error', code, message })
      setStatus('terminal')
    },
    fail(code, message) {
      handleServerMessage({ type: 'error', code, message })
    },
  }
}
