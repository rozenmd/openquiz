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

type Sample = {
  endsAt: number
  remainingMs: number
}

/**
 * Counts down to an absolute timestamp, so a late render or a tab switch
 * cannot drift. Announces "Time's up" once and calls `onEnd` once per round.
 * The sampled remaining time carries the deadline it was measured against,
 * so a new `endsAt` is never mistaken for the previous round's expiry.
 */
export function Countdown({
  endsAt,
  totalMs,
  label = 'Time remaining',
  onEnd,
  size = 'md',
  className,
}: CountdownProps) {
  const [sample, setSample] = useState<Sample | null>(() =>
    totalMs === undefined ? null : { endsAt, remainingMs: totalMs },
  )
  const endedRef = useRef(false)

  useEffect(() => {
    endedRef.current = false
    const takeSample = () => {
      setSample({ endsAt, remainingMs: Math.max(0, endsAt - Date.now()) })
    }

    takeSample()
    const interval = window.setInterval(takeSample, 200)
    return () => window.clearInterval(interval)
  }, [endsAt])

  // Ignore a sample from a previous deadline; show the full round instead.
  const current =
    sample?.endsAt === endsAt
      ? sample
      : totalMs === undefined
        ? null
        : { endsAt, remainingMs: totalMs }
  const remainingMs = current?.remainingMs ?? null
  const ended = current !== null && current.remainingMs === 0

  useEffect(() => {
    if (!ended || endedRef.current) {
      return
    }
    endedRef.current = true
    onEnd?.()
  }, [ended, onEnd])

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
