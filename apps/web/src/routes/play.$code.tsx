import { JOIN_CODE_REGEX } from '@openquiz/shared'
import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { StatusMessage } from '../components/ui'
import { PlayerFrame, RoomUnavailable } from '../features/play/frame'
import { joinProblem } from '../features/play/join'
import { PlayerRoom } from '../features/play/player-room'
import { getGame } from '../server/openquiz'
import type { GameResult } from '../server/openquiz'

export const Route = createFileRoute('/play/$code')({
  head: () => ({ meta: [{ title: 'Play · openquiz' }] }),
  loader: ({ params }): Promise<GameResult> =>
    JOIN_CODE_REGEX.test(params.code)
      ? getGame({ data: params.code })
      : Promise.resolve({
          ok: false,
          code: 'invalid_request',
          message: 'Invalid join code',
          status: 400,
        }),
  component: PlayGamePage,
})

function PlayGamePage() {
  const result = Route.useLoaderData()
  if (!result.ok) {
    return <RoomUnavailable message={joinProblem(result.code)} />
  }
  const { game } = result.value
  return (
    <ClientOnly
      fallback={
        <PlayerFrame>
          <StatusMessage>Opening game…</StatusMessage>
        </PlayerFrame>
      }
    >
      <PlayerRoom key={game.joinCode} game={game} />
    </ClientOnly>
  )
}
