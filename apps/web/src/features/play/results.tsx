import type {
  LeaderboardEntry,
  PlayerFinalView,
  PlayerLeaderboardView,
  PlayerRevealView,
} from '@openquiz/shared'
import { AnswerTiles, Leaderboard, ScreenHeader, StatusMessage } from '../../components/ui'

const numberFormat = new Intl.NumberFormat('en-US')

// A leaderboard may be partial. Only call someone "just ahead" if their
// rank (including ties) really abuts ours, not merely because they appear last.
export function justAhead(entries: ReadonlyArray<LeaderboardEntry>, rank: number) {
  const better = entries.filter((entry) => entry.rank < rank)
  const nearestRank = Math.max(...better.map((entry) => entry.rank))
  const nearest = better.filter((entry) => entry.rank === nearestRank)
  return nearestRank + nearest.length === rank ? nearest[0] : undefined
}

function Score({ rank, score }: { rank: number; score: number }) {
  return (
    <dl className="grid grid-cols-2 gap-4 border-y border-line py-5">
      <div>
        <dt className="text-body font-semibold sm:text-small text-ink-muted">Your rank</dt>
        <dd className="text-title font-semibold tabular-nums">#{rank}</dd>
      </div>
      <div>
        <dt className="text-body font-semibold sm:text-small text-ink-muted">Your score</dt>
        <dd className="text-title font-semibold tabular-nums">{numberFormat.format(score)}</dd>
      </div>
    </dl>
  )
}

export function RevealScreen({ view }: { view: PlayerRevealView }) {
  const title =
    view.chosenChoiceIndex === null ? 'No answer' : view.wasCorrect ? 'Correct!' : 'Not quite'
  return (
    <section className="my-auto flex flex-col gap-5">
      <ScreenHeader
        title={title}
        eyebrow={`Question ${view.question.number} of ${view.questionCount}`}
      />
      <StatusMessage
        tone={view.chosenChoiceIndex === null ? 'neutral' : view.wasCorrect ? 'success' : 'error'}
        announcement="polite"
      >
        <strong className="font-mono font-semibold tabular-nums">
          +{numberFormat.format(view.pointsAwarded)}
        </strong>{' '}
        points
      </StatusMessage>
      <AnswerTiles
        layout="phone"
        choices={view.question.choices.map((choice) => ({
          id: String(choice.index),
          label: choice.text,
        }))}
        selectedId={view.chosenChoiceIndex === null ? null : String(view.chosenChoiceIndex)}
        correctId={String(view.correctChoiceIndex)}
      />
      <Score rank={view.rank} score={view.score} />
    </section>
  )
}

export function StandingsScreen({ view }: { view: PlayerLeaderboardView | PlayerFinalView }) {
  const final = view.phase === 'final'
  const ahead = justAhead(view.leaderboard, view.rank)
  return (
    <>
      <section className="my-auto flex flex-col gap-5">
        <ScreenHeader
          title={final ? 'Final results' : 'Leaderboard'}
          eyebrow={final ? view.quizTitle : `After question ${view.questionNumber}`}
        />
        <Leaderboard
          label={ahead === undefined || final ? 'Your standing' : 'Just ahead and you'}
          entries={[
            ...(!final && ahead !== undefined
              ? [{ id: ahead.playerId, name: ahead.nickname, score: ahead.score, rank: ahead.rank }]
              : []),
            { id: view.playerId, name: view.nickname, score: view.score, rank: view.rank },
          ]}
          highlightId={view.playerId}
        />
      </section>
      {final ? (
        <a
          href="/"
          className="inline-flex min-h-14 items-center justify-center rounded-pill bg-brand px-5 text-heading font-semibold text-brand-ink"
        >
          Join another game
        </a>
      ) : null}
    </>
  )
}
