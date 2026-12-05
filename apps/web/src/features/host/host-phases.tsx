import type {
  HostFinalView,
  HostLeaderboardView,
  HostLobbyView,
  HostQuestionView,
  HostRevealView,
  HostView,
  LeaderboardEntry,
} from '@openquiz/shared'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import {
  AnswerTiles,
  Button,
  Countdown,
  EmptyState,
  JoinCode,
  LeaderboardRow,
  Panel,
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
      className="inline-flex min-h-11 items-center justify-center rounded-pill border border-line bg-surface px-5 font-semibold hover:bg-surface-2"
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
        <p className="min-w-0 font-semibold break-words text-ink-muted">{eyebrow}</p>
        <div className="flex flex-wrap items-center gap-2">
          {action === null ? (
            <QuizzesLink />
          ) : (
            <>
              <EndGame controls={controls} />
              <Button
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
      <h1 className="text-display font-extrabold tracking-tight text-balance break-words">
        {title}
      </h1>
    </header>
  )
}

export function Lobby({ view, origin }: { view: HostLobbyView; origin: string }) {
  const joinLink = new URL(`/play/${view.joinCode}`, origin)
  return (
    <>
      <Panel tone="brand">
        <div className="flex flex-col items-center justify-center gap-5 text-center sm:flex-row sm:gap-12 md:py-8">
          <div className="grid min-w-0 gap-4">
            <JoinCode code={view.joinCode} size="lg" />
            <p className="text-heading">
              Join at{' '}
              <a
                href={joinLink.origin}
                className="font-bold break-all underline decoration-1 underline-offset-4"
              >
                {joinLink.host}
              </a>
            </p>
          </div>
          <a href={joinLink.href} aria-label="Scan or open the join link" className="shrink-0">
            <QRCodeSVG
              value={joinLink.href}
              size={180}
              marginSize={4}
              level="M"
              className="size-28 rounded-tile sm:size-44"
            />
          </a>
        </div>
      </Panel>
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
  return <Countdown endsAt={endsAt} totalMs={view.question.timeLimitSeconds * 1000} />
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

function ScoreRows({
  entries,
  label,
}: {
  entries: ReadonlyArray<LeaderboardEntry>
  label: string
}) {
  return (
    <ol aria-label={label} className="grid gap-2 text-heading md:text-title">
      {entries.map(({ playerId, rank, nickname, score }) => (
        <LeaderboardRow key={playerId} rank={rank} name={nickname} score={score} />
      ))}
    </ol>
  )
}

export function Scores({ view }: { view: HostLeaderboardView | HostFinalView }) {
  const { leaderboard } = view
  if (leaderboard.length === 0) {
    return <EmptyState label="No scores yet" />
  }
  if (view.phase === 'leaderboard') {
    return <ScoreRows label="Top players" entries={leaderboard.slice(0, 5)} />
  }
  const remaining = leaderboard.slice(3)
  return (
    <>
      <ol aria-label="Top ranks" className="grid gap-3 md:grid-cols-3">
        {leaderboard.slice(0, 3).map(({ playerId, rank, nickname, score }) => (
          <li key={playerId}>
            <Panel tone={rank === 1 ? 'brand' : 'default'}>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 md:flex-col md:gap-3">
                <span className="font-mono text-title font-bold text-ink-muted">
                  <span className="sr-only">Rank </span>#{rank}
                </span>
                <strong className="min-w-0 text-title break-all">{nickname}</strong>
                <span className="text-heading font-semibold tabular-nums">
                  {score.toLocaleString('en-US')} points
                </span>
              </div>
            </Panel>
          </li>
        ))}
      </ol>
      {remaining.length > 0 ? <ScoreRows label="Remaining ranks" entries={remaining} /> : null}
    </>
  )
}
