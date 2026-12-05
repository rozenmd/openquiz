import { ExclamationTriangleIcon } from '@heroicons/react/20/solid'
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
  const [sample, setSample] = useState<Sample | null>(null)
  const endedDeadline = useRef<number | null>(null)

  useEffect(() => {
    const takeSample = () => {
      const remainingMs = Math.max(0, endsAt - Date.now())
      setSample({ endsAt, remainingMs })
      return remainingMs
    }

    if (takeSample() === 0) {
      return
    }
    const interval = window.setInterval(() => {
      if (takeSample() === 0) {
        window.clearInterval(interval)
      }
    }, 200)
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
  const ended = sample?.endsAt === endsAt && sample.remainingMs === 0

  useEffect(() => {
    if (!ended || endedDeadline.current === endsAt) {
      return
    }
    endedDeadline.current = endsAt
    onEnd?.()
  }, [ended, endsAt, onEnd])

  const seconds = remainingMs === null ? null : Math.ceil(remainingMs / 1000)
  const total = Math.max(totalMs ?? remainingMs ?? 0, 1)
  const progress = remainingMs === null ? 100 : Math.min(100, (remainingMs / total) * 100)

  const urgent = seconds !== null && seconds <= 5

  return (
    <div className={cn('flex w-full flex-col gap-2', className)}>
      <div
        role="timer"
        aria-label={label}
        aria-live="off"
        className="flex flex-wrap items-baseline gap-2"
      >
        <span
          aria-hidden="true"
          className={cn(
            'font-mono font-bold tabular-nums',
            size === 'lg' ? 'text-display' : 'text-title',
            urgent && 'text-danger-ink',
          )}
        >
          {seconds ?? '--'}
        </span>
        <span aria-hidden="true" className="text-label font-semibold text-ink-muted">
          sec
        </span>
        <span className="sr-only">
          {seconds === null ? 'Waiting for timer' : `${seconds} seconds`}
        </span>
        {urgent && !ended && (
          <span className="inline-flex items-center gap-1 text-small font-semibold text-danger-ink">
            <ExclamationTriangleIcon aria-hidden="true" className="size-5" />
            Final seconds
          </span>
        )}
      </div>
      <progress
        aria-hidden="true"
        value={progress}
        max={100}
        className={cn(
          'h-2 w-full appearance-none overflow-hidden rounded-pill bg-surface-2 [&::-webkit-progress-bar]:bg-surface-2',
          urgent
            ? '[&::-webkit-progress-value]:bg-danger [&::-moz-progress-bar]:bg-danger'
            : '[&::-webkit-progress-value]:bg-brand-strong [&::-moz-progress-bar]:bg-brand-strong',
        )}
      />
      <p role="status" className="text-small font-semibold text-danger-ink empty:sr-only">
        {ended && (
          <span className="inline-flex items-center gap-1">
            <ExclamationTriangleIcon aria-hidden="true" className="size-5" />
            Time’s up
          </span>
        )}
      </p>
    </div>
  )
}
