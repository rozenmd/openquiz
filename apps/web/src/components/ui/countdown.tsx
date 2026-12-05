import { useEffect, useRef, useState } from 'react'
import { cn } from './cn'

export type CountdownProps = {
  /** Absolute end time in milliseconds since the epoch. */
  endsAt: number
  /** Duration of the round; used for the progress bar. */
  totalMs?: number
  label?: string
  onEnd?: () => void
  size?: 'md' | 'lg'
  className?: string
}

/**
 * Counts down to an absolute timestamp, so a late render or a tab switch
 * cannot drift. Announces "Time's up" once and calls `onEnd` once.
 */
export function Countdown({
  endsAt,
  totalMs,
  label = 'Time remaining',
  onEnd,
  size = 'md',
  className,
}: CountdownProps) {
  const [remainingMs, setRemainingMs] = useState<number | null>(totalMs ?? null)
  const endedRef = useRef(false)

  useEffect(() => {
    endedRef.current = false
    const tick = () => setRemainingMs(Math.max(0, endsAt - Date.now()))

    tick()
    const interval = window.setInterval(tick, 200)
    return () => window.clearInterval(interval)
  }, [endsAt])

  const ended = remainingMs === 0

  useEffect(() => {
    if (!ended || endedRef.current) {
      return
    }
    if (endsAt > Date.now()) {
      return
    }
    endedRef.current = true
    onEnd?.()
  }, [ended, endsAt, onEnd])

  const seconds = remainingMs === null ? null : Math.ceil(remainingMs / 1000)
  const total = Math.max(totalMs ?? remainingMs ?? 0, 1)
  const progress = remainingMs === null ? 100 : Math.min(100, (remainingMs / total) * 100)

  return (
    <div className={cn('flex w-full flex-col gap-2', className)}>
      <div role="timer" aria-live="off" className="flex items-baseline gap-2">
        <span className="sr-only">{label}: </span>
        <span
          aria-hidden="true"
          className={cn(
            'font-mono font-bold tabular-nums',
            size === 'lg' ? 'text-display' : 'text-title',
            ended && 'text-danger-ink',
          )}
        >
          {seconds ?? '--'}
        </span>
        <span aria-hidden="true" className="text-label font-semibold uppercase text-ink-muted">
          sec
        </span>
        <span className="sr-only">{seconds ?? 0} seconds</span>
      </div>
      <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-pill bg-surface-2">
        <div
          className={cn(
            'h-full rounded-pill transition-[width] duration-200 ease-linear',
            ended ? 'bg-danger' : 'bg-brand-strong',
          )}
          style={{ width: `${progress}%` }}
        />
      </div>
      {ended ? (
        <p role="status" className="text-small font-semibold text-danger-ink">
          Time’s up
        </p>
      ) : null}
    </div>
  )
}
