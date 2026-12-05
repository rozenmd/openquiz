import { useId } from 'react'
import { cn } from './cn'
import { EmptyState } from './states'

export type LeaderboardEntry = {
  rank?: number
  id: string
  name: string
  score: number
}

export type LeaderboardRowProps = {
  rank: number
  name: string
  score: number
  as?: 'li' | 'tr'
  highlight?: boolean
  className?: string
}

function formatScore(score: number): string {
  return String(score).replaceAll(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** One ranked row; the highlighted row carries a visible "You" label. */
export function LeaderboardRow({
  rank,
  name,
  score,
  as: Row = 'li',
  highlight = false,
  className,
}: LeaderboardRowProps) {
  const tabular = Row === 'tr'
  const Value = tabular ? 'td' : 'span'
  const Name = tabular ? 'th' : 'span'
  return (
    <Row
      className={cn(
        'border-t border-line',
        !tabular && 'grid grid-cols-[auto_1fr_auto] items-baseline',
        highlight && 'bg-brand/10',
        className,
      )}
    >
      <Value className="py-3 pe-3 tabular-nums">
        {!tabular && <span className="sr-only">Rank </span>}
        {rank}
      </Value>
      <Name
        scope={tabular ? 'row' : undefined}
        className="min-w-0 py-3 pe-3 text-start font-semibold wrap-anywhere"
      >
        <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
          <span>{name}</span>
          {highlight && <span>You</span>}
        </span>
      </Name>
      <Value className="py-3 text-end tabular-nums">{formatScore(score)}</Value>
    </Row>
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
    <section aria-labelledby={headingId} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <h2 id={headingId} className="max-w-[40ch] text-heading font-semibold wrap-anywhere">
        {label}
      </h2>
      {entries.length === 0 ? (
        <EmptyState label={emptyLabel} />
      ) : (
        <table aria-labelledby={headingId} className="w-full border-collapse text-start text-body">
          <thead className="text-label">
            <tr>
              <th scope="col" className="w-px pb-2 pe-3 text-start font-medium">
                Rank
              </th>
              <th scope="col" className="pb-2 pe-3 text-start font-medium">
                Player
              </th>
              <th scope="col" className="w-px pb-2 text-end font-medium">
                Score
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, index) => (
              <LeaderboardRow
                as="tr"
                key={entry.id}
                rank={entry.rank ?? index + 1}
                name={entry.name}
                score={entry.score}
                highlight={entry.id === highlightId}
              />
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
