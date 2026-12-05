import { generatePlayerToken } from '@openquiz/shared'
import type { GameStatus, PlayerView } from '@openquiz/shared'
import { useCallback, useEffect, useState } from 'react'
import { ScreenHeader, StatusMessage } from '../../components/ui'
import { createRoomConnection } from '../../lib/room-connection'
import type { RoomConnection, RoomConnectionOptions } from '../../lib/room-connection'
import { useRoomConnection } from '../../lib/use-room-connection'
import { OtherCodeLink, PlayerFrame, RoomUnavailable } from './frame'
import { blockedReason, joinProblem, rememberSeat, savedSeat } from './join'
import { NicknameScreen } from './nickname-screen'
import { QuestionScreen } from './question-screen'
import { RevealScreen, StandingsScreen } from './results'

interface PlayerRoomProps {
  readonly game: GameStatus
  readonly createConnection?: (options: RoomConnectionOptions) => RoomConnection
}
interface Seat {
  readonly savedToken: string | null
  readonly generation: number
  readonly error?: string
}

export function PlayerRoom({ game, createConnection = createRoomConnection }: PlayerRoomProps) {
  const [seat, setSeat] = useState<Seat>(() => ({
    savedToken: savedSeat(game.joinCode),
    generation: 0,
  }))
  const loseSeat = useCallback(() => {
    rememberSeat(game.joinCode, null)
    // Drop the client's in-memory identity and stale view along with the saved token.
    setSeat((previous) => ({
      generation: previous.generation + 1,
      savedToken: null,
      error: joinProblem('player_unknown'),
    }))
  }, [game.joinCode])
  const problem = blockedReason(game, seat.savedToken)
  return problem === undefined ? (
    <PlayerSeat
      key={seat.generation}
      seat={seat}
      loseSeat={loseSeat}
      game={game}
      createConnection={createConnection}
    />
  ) : (
    <RoomUnavailable message={problem} />
  )
}

// Compatible with both versions of the independently integrated room client.
function isTerminal(status: string) {
  return status === 'terminal'
}

function PlayerSeat({
  game,
  createConnection,
  seat,
  loseSeat,
}: Required<PlayerRoomProps> & { seat: Seat; loseSeat: () => void }) {
  const { joinCode } = game
  const [{ connection, token }] = useState(() => {
    const token = seat.savedToken ?? generatePlayerToken()
    return { token, connection: createConnection({ joinCode, role: 'player', playerToken: token }) }
  })
  const [recovery, setRecovery] = useState({ waiting: false, revision: 0 })

  // Install the reload handshake BEFORE the hook opens the socket. A lost
  // first rejoin is retried at the next open. After the first player view the
  // room client itself owns all reconnect handshakes.
  useEffect(
    () =>
      connection.subscribe((event) => {
        if (event.type === 'status') {
          if (event.status === 'open' && connection.view === null && seat.savedToken !== null) {
            connection.send({ type: 'player.rejoin', playerToken: seat.savedToken })
          } else if (event.status === 'open' && connection.view === null) {
            setRecovery((state) => (state.waiting ? { ...state, waiting: false } : state))
          } else if (event.status === 'reconnecting' || event.status === 'closed') {
            setRecovery((state) => ({ ...state, waiting: true }))
          }
        } else if (event.type === 'view' && event.view.role === 'player') {
          rememberSeat(joinCode, event.view.playerToken)
          // A new authoritative view after reconnect reconciles pending answers.
          setRecovery((state) =>
            state.waiting ? { waiting: false, revision: state.revision + 1 } : state,
          )
        } else if (event.type === 'error') {
          if (event.code === 'player_unknown' || event.code === 'unauthorized') {
            loseSeat()
          } else if (
            connection.view === null &&
            (seat.savedToken === null ||
              event.code === 'game_finished' ||
              event.code === 'game_not_found')
          ) {
            rememberSeat(joinCode, null)
          }
        }
      }),
    [connection, joinCode, loseSeat, seat.savedToken],
  )

  const room = useRoomConnection({ joinCode, role: 'player', connection })
  const view = room.view?.role === 'player' ? room.view : null
  const code = room.error?.code
  const terminal = isTerminal(room.status)
  const blocked = code === 'room_full'
  if (
    code !== undefined &&
    ((terminal && (view !== null || !blocked)) ||
      (view === null && (code === 'game_not_found' || code === 'game_finished')))
  ) {
    return <RoomUnavailable message={joinProblem(code)} />
  }
  const connected = room.status === 'open' && !recovery.waiting
  const restoring = view === null && seat.savedToken !== null

  return (
    <PlayerFrame code={joinCode}>
      <p className="sr-only" role="status" aria-atomic="true">
        {phaseAnnouncement(view)}
      </p>
      {!terminal && recovery.waiting && !restoring ? (
        <StatusMessage>Reconnecting…</StatusMessage>
      ) : null}
      {view === null ? (
        restoring ? (
          <section className="my-auto flex flex-col gap-4">
            <StatusMessage>
              {code === undefined ? 'Rejoining game…' : joinProblem(code)}
            </StatusMessage>
            <OtherCodeLink />
          </section>
        ) : (
          <NicknameScreen
            quizTitle={game.quizTitle}
            room={room}
            blocked={blocked || terminal}
            initialError={seat.error}
            onJoin={(nickname) => {
              // Persist before the first frame: losing the first view must not strand this nickname.
              rememberSeat(joinCode, token)
              room.join(nickname)
            }}
          />
        )
      ) : view.phase === 'lobby' ? (
        <section className="my-auto flex flex-col gap-5">
          <ScreenHeader title={`You’re in, ${view.nickname}`} eyebrow={view.quizTitle} />
          <StatusMessage>Waiting for the host to start.</StatusMessage>
        </section>
      ) : view.phase === 'question' ? (
        <QuestionScreen
          key={`${view.question.index}:${recovery.revision}`}
          view={view}
          room={room}
          connected={connected}
        />
      ) : view.phase === 'reveal' ? (
        <RevealScreen view={view} />
      ) : (
        <StandingsScreen view={view} connected={connected} />
      )}
    </PlayerFrame>
  )
}

// This live region stays mounted across views; the timer does not talk over it.
function phaseAnnouncement(view: PlayerView | null) {
  if (view === null) {
    return ''
  }
  switch (view.phase) {
    case 'lobby':
      return `You're in the lobby, ${view.nickname}.`
    case 'question':
      return `Question ${view.question.number} of ${view.questionCount}. ${view.question.text}`
    case 'reveal':
      return `${view.chosenChoiceIndex === null ? 'No answer' : view.wasCorrect ? 'Correct answer' : 'Incorrect answer'}. ${view.pointsAwarded} points gained. Score ${view.score}. Rank ${view.rank}.`
    case 'leaderboard':
      return `Leaderboard. Rank ${view.rank}, score ${view.score}.`
    case 'final':
      return `Game over. Final rank ${view.rank}, score ${view.score}.`
  }
}
