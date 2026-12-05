import type { ReactNode } from 'react'
import { useId } from 'react'
import { cn } from './cn'

export type PanelTone = 'default' | 'quiet' | 'brand'

const TONE_CLASSES: Record<PanelTone, string> = {
  default: 'border-line bg-surface shadow-card',
  quiet: 'border-line bg-surface-2',
  brand: 'border-brand/40 bg-brand/10',
}

export type PanelProps = {
  title?: string
  actions?: ReactNode
  children: ReactNode
  tone?: PanelTone
  className?: string
}

/** Rounded surface for a group of controls or read-only data. */
export function Panel({ title, actions, children, tone = 'default', className }: PanelProps) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={title === undefined ? undefined : titleId}
      className={cn('rounded-card border p-5 sm:p-6', TONE_CLASSES[tone], className)}
    >
      {title === undefined ? null : (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id={titleId} className="text-heading font-bold">
            {title}
          </h2>
          {actions}
        </header>
      )}
      {title === undefined && actions !== undefined ? (
        <div className="mb-4 flex justify-end">{actions}</div>
      ) : null}
      {children}
    </section>
  )
}
