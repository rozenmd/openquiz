import type { ReactNode } from 'react'
import { cn } from './cn'

export type StatusTone = 'neutral' | 'success' | 'error'

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'border-line bg-surface-2 text-ink',
  success: 'border-success/40 bg-success-soft text-success-ink',
  error: 'border-danger/40 bg-danger-soft text-danger-ink',
}

function StatusIcon({ tone }: { tone: StatusTone }) {
  if (tone === 'success') {
    return (
      <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" aria-hidden="true">
        <path
          d="m20 6-11 11-5-5"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }

  if (tone === 'error') {
    return (
      <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M12 3 22 21H2L12 3Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M12 10v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="18" r="1" fill="currentColor" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M12 11v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="8" r="1" fill="currentColor" />
    </svg>
  )
}

export type StatusMessageProps = {
  children: ReactNode
  tone?: StatusTone
  className?: string
}

/** Inline status with an icon; errors are announced immediately. */
export function StatusMessage({ children, tone = 'neutral', className }: StatusMessageProps) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-center gap-2 rounded-tile border px-4 py-3 text-small font-semibold',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <StatusIcon tone={tone} />
      <span>{children}</span>
    </p>
  )
}

export type EmptyStateProps = {
  label: string
  action?: ReactNode
  className?: string
}

/** Dashed placeholder for an empty list or a screen waiting for data. */
export function EmptyState({ label, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-4 py-8 text-center',
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-6 text-ink-muted" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
      </svg>
      <p className="text-small font-semibold text-ink-muted">{label}</p>
      {action}
    </div>
  )
}
