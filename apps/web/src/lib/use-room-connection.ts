import type { ClientMessage, ErrorCode, RoomView } from '@openquiz/shared'
import { useEffect, useMemo, useState } from 'react'
import type { RoomConnection, RoomConnectionStatus, RoomRole } from './room-connection'
import { createRoomConnection, guardAdvance } from './room-connection'

/**
 * React overlay over `RoomConnection`. Pass `connection` to drive a
 * `createFakeRoomConnection()` in tests or while a room phase is still being
 * built; otherwise a real connection is created for the join code.
 *
 * The connection is replaced when `joinCode`, `role` or the injected
 * connection changes, so a route that switches rooms does not keep sending to
 * the old one. An injected connection must be stable between renders (create
 * it outside the component or in `useState`/`useMemo`).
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

interface BoundConnection {
  readonly connection: RoomConnection
  readonly status: RoomConnectionStatus
  readonly view: RoomView | null
  readonly error: { readonly code: ErrorCode; readonly message: string } | null
}

export function useRoomConnection(options: UseRoomConnectionOptions): RoomConnectionSnapshot {
  const { joinCode, role, connection: injected } = options
  const connection = useMemo(
    () => injected ?? createRoomConnection({ joinCode, role }),
    [injected, joinCode, role],
  )

  const [bound, setBound] = useState<BoundConnection>(() => ({
    connection,
    status: connection.status,
    view: connection.view,
    error: connection.error,
  }))

  let snapshot = bound
  if (bound.connection !== connection) {
    // Rotate the snapshot during render so the previous room's view is never
    // shown for the new connection. React re-renders immediately after the
    // state adjustment, and `bound` then matches `connection`.
    snapshot = {
      connection,
      status: connection.status,
      view: connection.view,
      error: connection.error,
    }
    setBound(snapshot)
  }

  useEffect(() => {
    const unsubscribe = connection.subscribe((event) => {
      setBound((previous) => {
        if (previous.connection !== connection) {
          return previous
        }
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
    status: snapshot.status,
    view: snapshot.view,
    error: snapshot.error,
    join: (nickname) => {
      connection.join(nickname)
    },
    send: (message) => connection.send(guardAdvance(message, snapshot.view)),
  }
}
