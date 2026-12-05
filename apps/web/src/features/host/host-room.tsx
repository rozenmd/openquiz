import type { ErrorCode, HostView } from '@openquiz/shared'
import { useMemo, useState } from 'react'
import { HostScreen, StatusMessage } from '../../components/ui'
import type { RoomConnection, RoomConnectionStatus } from '../../lib/room-connection'
import { createRoomConnection } from '../../lib/room-connection'
import { useRoomConnection } from '../../lib/use-room-connection'
import { useHostControls } from './host-controls'
import { Lobby, PhaseHeader, QuizzesLink, Round, Scores, phaseLabel } from './host-phases'

function terminalTitle(code: ErrorCode): string {
  switch (code) {
    case 'game_not_found':
    case 'not_found':
      return 'Room not found'
    case 'forbidden':
    case 'unauthorized':
      return 'You’re not the host of this game'
    case 'game_finished':
      return 'Game ended'
    default:
      return 'Room unavailable'
  }
}

export function Unavailable({ code, message }: { code: ErrorCode; message: string }) {
  return (
    <HostScreen>
      <h1 className="max-w-[35ch] text-display font-semibold tracking-tight text-balance">
        {terminalTitle(code)}
      </h1>
      <StatusMessage tone="error">{message}</StatusMessage>
      <div>
        <QuizzesLink />
      </div>
    </HostScreen>
  )
}

// A typed fatal frame followed by a close. The engine's dedicated terminal
// status distinguishes this from a socket lost in transit.
function isTerminal(status: RoomConnectionStatus | 'terminal') {
  return status === 'closed' || status === 'terminal'
}

type HostRoomProps = {
  joinCode: string
  connection?: RoomConnection
  origin?: string
}

export function HostRoom({ joinCode, connection: injected, origin }: HostRoomProps) {
  const connection = useMemo(
    () => injected ?? createRoomConnection({ joinCode, role: 'host' }),
    [injected, joinCode],
  )
  const snapshot = useRoomConnection({ joinCode, role: 'host', connection })
  const { view: frame, error, status } = snapshot
  const view = frame?.role === 'host' ? frame : null

  // On a reconnect 'open' precedes the new host.join view. Keep the old board
  // on screen but don't let the host act against that stale phase.
  const [offlineView, setOfflineView] = useState<HostView | null>(null)
  if (status !== 'open' && offlineView !== view) {
    setOfflineView(view)
  }
  const ready = status === 'open' && view !== null && view !== offlineView
  const phase = view === null ? '' : phaseLabel(view)
  const controls = useHostControls(phase, ready, connection)
  const message = error?.message ?? controls.error

  if (isTerminal(status) && error !== null) {
    return <Unavailable {...error} />
  }
  if (frame?.role === 'player') {
    return (
      <Unavailable
        code="forbidden"
        message="Open this room in the browser that started the game."
      />
    )
  }
  return (
    <HostScreen>
      <p role="status" aria-atomic="true" className="sr-only">
        {phase}
      </p>
      {message === null ? null : <StatusMessage tone="error">{message}</StatusMessage>}
      {view === null ? (
        <>
          <h1 className="max-w-[35ch] text-display font-semibold tracking-tight">Game room</h1>
          <StatusMessage>
            {status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}
          </StatusMessage>
        </>
      ) : (
        <>
          {ready ? null : <StatusMessage>Reconnecting…</StatusMessage>}
          <PhaseHeader key={phase} view={view} controls={controls} />
          {view.phase === 'lobby' ? (
            <Lobby ready={ready} view={view} origin={origin ?? window.location.origin} />
          ) : view.phase === 'question' || view.phase === 'reveal' ? (
            <Round view={view} />
          ) : (
            <Scores view={view} />
          )}
        </>
      )}
    </HostScreen>
  )
}
