import { useId } from 'react'
import { cn } from './cn'
import { EmptyState } from './states'

export type LeaderboardEntry = {
  id: string
  name: string
  score: number
}

export type LeaderboardRowProps = {
  rank: number
  name: string
  score: number
  highlight?: boolean
}

function formatScore(score: number): string {
  return String(score).replaceAll(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** One ranked row; the highlighted row carries a visible "You" label. */
export function LeaderboardRow({ rank, name, score, highlight = false }: LeaderboardRowProps) {
  return (
    <li
      className={cn(
        'flex min-h-14 items-center gap-3 rounded-tile border px-3 py-2',
        highlight ? 'border-brand bg-brand/15' : 'border-line bg-surface',
      )}
    >
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-full font-mono text-small font-bold tabular-nums',
          rank <= 3 ? 'bg-brand text-brand-ink' : 'bg-surface-2 text-ink-muted',
        )}
        aria-hidden="true"
      >
        {rank}
      </span>
      <span className="sr-only">Rank {rank}</span>
      <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
      {highlight ? (
        <span className="rounded-pill bg-brand px-2 py-0.5 text-label font-bold uppercase text-brand-ink">
          You
        </span>
      ) : null}
      <span className="font-mono text-body font-bold tabular-nums">{formatScore(score)}</span>
    </li>
  )
}

export type LeaderboardProps = {
  entries: ReadonlyArray<LeaderboardEntry>
  highlightId?: string
  label?: string
  emptyLabel?: string
  className?: string
}

/** Ordered final ranking; empty until the first scores arrive. */
export function Leaderboard({
  entries,
  highlightId,
  label = 'Leaderboard',
  emptyLabel = 'No scores yet',
  className,
}: LeaderboardProps) {
  const headingId = useId()

  return (
    <section aria-labelledby={headingId} className={cn('flex flex-col gap-3', className)}>
      <h2 id={headingId} className="text-label font-semibold uppercase text-ink-muted">
        {label}
      </h2>
      {entries.length === 0 ? (
        <EmptyState label={emptyLabel} />
      ) : (
        <ol className="flex flex-col gap-2">
          {entries.map((entry, index) => (
            <LeaderboardRow
              key={entry.id}
              rank={index + 1}
              name={entry.name}
              score={entry.score}
              highlight={entry.id === highlightId}
            />
          ))}
        </ol>
      )}
    </section>
  )
}
