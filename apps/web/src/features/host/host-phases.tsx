import type {
  HostFinalView,
  HostLeaderboardView,
  HostLobbyView,
  HostQuestionView,
  HostRevealView,
  HostView,
} from '@openquiz/shared'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import {
  AnswerTiles,
  Button,
  Countdown,
  EmptyState,
  JoinCode,
  PlayerList,
} from '../../components/ui'
import type { HostControls } from './host-controls'
import { EndGame } from './host-controls'

export function phaseLabel(view: HostView): string {
  switch (view.phase) {
    case 'lobby':
      return 'Lobby'
    case 'question':
      return `Question ${view.question.number} of ${view.questionCount}`
    case 'reveal':
      return `Answer reveal · Question ${view.question.number} of ${view.questionCount}`
    case 'leaderboard':
      return `Leaderboard · Question ${view.questionNumber} of ${view.questionCount}`
    case 'final':
      return 'Final results'
  }
}

export function QuizzesLink() {
  return (
    <a
      className="inline-flex min-h-14 items-center justify-center rounded-pill bg-brand px-5 text-heading font-semibold text-brand-ink"
      href="/quizzes"
    >
      Back to my quizzes
    </a>
  )
}

export function PhaseHeader({ view, controls }: { view: HostView; controls: HostControls }) {
  let title: string
  let eyebrow: string
  let action: string | null
  switch (view.phase) {
    case 'lobby':
      title = view.quizTitle
      eyebrow = 'Lobby'
      action = 'Start'
      break
    case 'question':
    case 'reveal':
      title = view.question.text
      eyebrow = phaseLabel(view)
      action = view.phase === 'reveal' ? 'Next' : 'Reveal answer'
      break
    case 'leaderboard':
      title = 'Leaderboard'
      eyebrow = `Question ${view.questionNumber} of ${view.questionCount}`
      action = view.isLastQuestion ? 'Show final results' : 'Next question'
      break
    case 'final':
      title = 'Final results'
      eyebrow = view.quizTitle
      action = null
      break
  }
  const command = view.phase === 'lobby' ? 'host.start' : 'host.advance'
  return (
    <header className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line pb-3">
        <div className="grid min-w-0 gap-1">
          <p className="min-w-0 max-w-[65ch] font-medium break-words text-ink-muted tabular-nums">
            {eyebrow}
          </p>
          {view.phase !== 'lobby' && view.phase !== 'final' ? (
            <p className="font-mono text-body tabular-nums">
              Join code {view.joinCode.slice(0, 3)} {view.joinCode.slice(3)}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {action === null ? (
            <QuizzesLink />
          ) : (
            <>
              <EndGame controls={controls} />
              <Button
                size="lg"
                disabled={
                  controls.disabled || (view.phase === 'lobby' && view.players.length === 0)
                }
                aria-busy={controls.pending === command}
                onClick={() => controls.perform(command)}
              >
                {controls.pending === command
                  ? command === 'host.start'
                    ? 'Starting…'
                    : 'Advancing…'
                  : action}
              </Button>
            </>
          )}
        </div>
      </div>
      <h1 className="max-w-[35ch] text-display font-semibold tracking-tight text-balance break-words">
        {title}
      </h1>
    </header>
  )
}

export function Lobby({
  view,
  origin,
  ready,
}: {
  view: HostLobbyView
  origin: string
  ready: boolean
}) {
  const joinLink = new URL('/', origin)
  joinLink.searchParams.set('code', view.joinCode)
  return (
    <>
      <div className="flex flex-col items-center justify-center gap-6 border-y border-line py-6 text-center sm:flex-row sm:gap-16 md:py-12">
        <div className="grid min-w-0 gap-4">
          <JoinCode code={view.joinCode} size="lg" />
          <p className="max-w-[45ch] text-heading text-pretty md:text-title">
            Join at <b className="font-semibold break-all">{joinLink.host}</b>
          </p>
        </div>
        <a
          href={ready ? joinLink.href : undefined}
          aria-label="Scan or open the join link"
          className="shrink-0"
        >
          <QRCodeSVG
            value={joinLink.href}
            size={192}
            marginSize={4}
            level="M"
            className="size-28 sm:size-48"
          />
        </a>
      </div>
      <PlayerList
        players={view.players.map(({ nickname }) => nickname)}
        emptyLabel="Waiting for players"
      />
    </>
  )
}

function QuestionClock({ view }: { view: HostQuestionView }) {
  // Convert the server deadline to this clock once per question. Roster/count
  // broadcasts and reconnects must not restart an already running countdown.
  const [endsAt] = useState(() => Date.now() + Math.max(0, view.endsAt - view.serverTime))
  return <Countdown size="lg" endsAt={endsAt} totalMs={view.question.timeLimitSeconds * 1000} />
}

export function Round({ view }: { view: HostQuestionView | HostRevealView }) {
  const choices = view.question.choices.map(({ index, text }) => ({
    id: String(index),
    label: text,
  }))
  const reveal =
    view.phase === 'reveal'
      ? {
          correctId: String(view.correctChoiceIndex),
          counts: Object.fromEntries(
            view.choiceCounts.map((count, index) => [String(index), count]),
          ),
        }
      : {}
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-heading font-semibold tabular-nums md:text-title">
          {view.answeredCount} of {view.playerCount} answered
        </p>
        {view.phase === 'question' ? (
          <div className="w-32 sm:w-48">
            <QuestionClock key={`${view.question.index}:${view.endsAt}`} view={view} />
          </div>
        ) : null}
      </div>
      <AnswerTiles layout="host" choices={choices} {...reveal} />
    </>
  )
}

export function Scores({ view }: { view: HostLeaderboardView | HostFinalView }) {
  const final = view.phase === 'final'
  const entries = final ? view.leaderboard : view.leaderboard.slice(0, 5)
  if (entries.length === 0) {
    return <EmptyState label="No scores yet" />
  }
  return (
    <table
      aria-label={final ? 'Final standings' : 'Top players'}
      className="w-full table-fixed border-collapse text-left tabular-nums"
    >
      <thead className="text-body text-ink-muted">
        <tr className="border-b border-line">
          <th scope="col" className="w-[4ch] pb-3 font-medium md:w-[15%]">
            Rank
          </th>
          <th scope="col" className="px-3 pb-3 font-medium">
            Player
          </th>
          <th scope="col" className="w-[8ch] pb-3 text-right font-medium md:w-1/4">
            Score
          </th>
        </tr>
      </thead>
      <tbody>
        {entries.map(({ playerId, rank, nickname, score }) => (
          <tr
            key={playerId}
            className={
              final && rank <= 3
                ? 'border-b border-line text-title font-semibold md:text-display'
                : 'border-b border-line text-heading md:text-title'
            }
          >
            <td className="py-3 font-mono">{rank}</td>
            <th scope="row" className="px-3 py-3 font-medium [overflow-wrap:anywhere]">
              {nickname}
            </th>
            <td className="py-3 text-right font-mono">{score.toLocaleString('en-US')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
