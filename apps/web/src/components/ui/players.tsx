import { useId } from 'react'
import { cn } from './cn'
import { EmptyState } from './states'

export type PlayerChipProps = {
  name: string
  className?: string
}

/** One lobby nickname. */
export function PlayerChip({ name, className }: PlayerChipProps) {
  return (
    <li
      className={cn(
        'max-w-full rounded-pill bg-surface-2 px-3 py-1.5 text-small wrap-anywhere',
        className,
      )}
    >
      {name}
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
    <section aria-labelledby={headingId} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="max-w-[40ch] text-heading font-semibold wrap-anywhere">
          {label}
        </h2>
        <p role="status" className="text-small tabular-nums">
          {players.length}
          <span className="sr-only"> players</span>
        </p>
      </div>
      {players.length === 0 ? (
        <EmptyState label={emptyLabel} />
      ) : (
        <ul role="list" className="flex flex-wrap gap-2">
          {players.map((name, index) => (
            <PlayerChip key={`${name}-${index}`} name={name} />
          ))}
        </ul>
      )}
    </section>
  )
}
