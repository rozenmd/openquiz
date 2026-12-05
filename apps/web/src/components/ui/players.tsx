import { useId } from 'react'
import { cn } from './cn'
import { EmptyState } from './states'

export type PlayerChipProps = {
  name: string
  className?: string
}

/** One lobby player: initial badge plus nickname. */
export function PlayerChip({ name, className }: PlayerChipProps) {
  const initial = name.trim().charAt(0).toUpperCase() || '?'

  return (
    <li
      className={cn(
        'inline-flex min-h-11 max-w-full items-center gap-2 rounded-pill border border-line bg-surface px-3 py-1.5',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-[0.7rem] font-bold uppercase text-ink"
      >
        {initial}
      </span>
      <span className="min-w-0 truncate text-small font-semibold">{name}</span>
    </li>
  )
}

export type PlayerListProps = {
  players: ReadonlyArray<string>
  label?: string
  emptyLabel?: string
  className?: string
}

/** Lobby list with a live count and an empty state. */
export function PlayerList({
  players,
  label = 'Players',
  emptyLabel = 'No players yet',
  className,
}: PlayerListProps) {
  const headingId = useId()

  return (
    <section aria-labelledby={headingId} className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="text-label font-semibold uppercase text-ink-muted">
          {label}
        </h2>
        <span className="font-mono text-small tabular-nums text-ink-muted">{players.length}</span>
      </div>
      {players.length === 0 ? (
        <EmptyState label={emptyLabel} />
      ) : (
        <ul className="flex flex-wrap gap-2">
          {players.map((name, index) => (
            <PlayerChip key={`${name}-${index}`} name={name} />
          ))}
        </ul>
      )}
    </section>
  )
}
