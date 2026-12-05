import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InboxIcon,
  InformationCircleIcon,
} from '@heroicons/react/20/solid'
import type { ReactNode } from 'react'
import { cn } from './cn'

export type StatusTone = 'neutral' | 'loading' | 'success' | 'error'

const STATUS_STYLES = {
  neutral: { Icon: InformationCircleIcon, ink: 'text-ink-muted' },
  loading: { Icon: ArrowPathIcon, ink: 'text-ink-muted' },
  success: { Icon: CheckCircleIcon, ink: 'text-success-ink' },
  error: { Icon: ExclamationTriangleIcon, ink: 'text-danger-ink' },
} satisfies Record<StatusTone, { Icon: typeof InformationCircleIcon; ink: string }>

export type StatusMessageProps = {
  children: ReactNode
  tone?: StatusTone
  announcement?: 'polite' | 'assertive'
  className?: string
}

/** Errors default to urgent; callers may set announcement independently of tone. */
export function StatusMessage({
  children,
  tone = 'neutral',
  announcement = tone === 'error' ? 'assertive' : 'polite',
  className,
}: StatusMessageProps) {
  const { Icon, ink } = STATUS_STYLES[tone]

  return (
    <p
      role={announcement === 'assertive' ? 'alert' : 'status'}
      className={cn('flex min-w-0 items-start gap-2 text-small leading-6', ink, className)}
    >
      <Icon aria-hidden="true" className="relative top-0.5 size-5 shrink-0" />
      <span className="max-w-[56ch] wrap-anywhere">{children}</span>
    </p>
  )
}

export type EmptyStateProps = {
  label: string
  action?: ReactNode
  className?: string
}

/** Non-live placeholder for an empty collection, optionally with a next action. */
export function EmptyState({ label, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex min-w-0 flex-col items-start gap-3 py-4', className)}>
      <p className="flex items-start gap-2 text-small leading-6">
        <InboxIcon aria-hidden="true" className="relative top-0.5 size-5 shrink-0" />
        <span className="max-w-[56ch] wrap-anywhere">{label}</span>
      </p>
      {action}
    </div>
  )
}
