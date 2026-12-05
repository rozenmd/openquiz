import type { ClientMessage, ErrorCode, RoomView } from '@openquiz/shared'
import { useEffect, useState } from 'react'
import type { RoomConnection, RoomConnectionStatus, RoomRole } from './room-connection'
import { createRoomConnection } from './room-connection'

/**
 * React overlay over `RoomConnection`. Pass `connection` to drive a
 * `createFakeRoomConnection()` in tests or while a room phase is still being
 * built; otherwise a real connection is created for the join code.
 */
export interface UseRoomConnectionOptions {
  readonly joinCode: string
  readonly role: RoomRole
  readonly connection?: RoomConnection
}

export interface RoomConnectionSnapshot {
  readonly status: RoomConnectionStatus
  readonly view: RoomView | null
  readonly error: { readonly code: ErrorCode; readonly message: string } | null
  readonly join: (nickname: string) => void
  readonly send: (message: ClientMessage) => boolean
}

export function useRoomConnection(options: UseRoomConnectionOptions): RoomConnectionSnapshot {
  const { joinCode, role, connection: injected } = options
  const [connection] = useState<RoomConnection>(
    () => injected ?? createRoomConnection({ joinCode, role }),
  )
  const [state, setState] = useState(() => ({
    status: connection.status,
    view: connection.view,
    error: null as { readonly code: ErrorCode; readonly message: string } | null,
  }))

  useEffect(() => {
    const unsubscribe = connection.subscribe((event) => {
      setState((previous) => {
        if (event.type === 'status') {
          return { ...previous, status: event.status }
        }
        if (event.type === 'view') {
          return { ...previous, view: event.view, error: null }
        }
        return { ...previous, error: { code: event.code, message: event.message } }
      })
    })
    connection.connect()

    return () => {
      unsubscribe()
      connection.disconnect()
    }
  }, [connection])

  return {
    ...state,
    join: (nickname) => {
      connection.join(nickname)
    },
    send: (message) => connection.send(message),
  }
}
