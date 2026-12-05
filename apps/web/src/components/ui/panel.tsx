import type { ReactNode } from 'react'
import { useId } from 'react'
import { cn } from './cn'

export type PanelTone = 'default' | 'quiet' | 'brand'

const TONE_CLASSES: Record<PanelTone, string> = {
  default: '',
  quiet: 'rounded-card inset-ring inset-ring-line bg-surface-2 p-4 sm:p-6',
  brand: 'rounded-card bg-brand/10 p-4 sm:p-6',
}

export type PanelProps = {
  title?: string
  actions?: ReactNode
  children: ReactNode
  tone?: PanelTone
  className?: string
}

/** Section for a group of controls or read-only data. */
export function Panel({ title, actions, children, tone = 'default', className }: PanelProps) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={title === undefined ? undefined : titleId}
      className={cn('flex min-w-0 flex-col gap-4', TONE_CLASSES[tone], className)}
    >
      {title === undefined ? null : (
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={titleId} className="max-w-[40ch] text-heading font-semibold wrap-anywhere">
            {title}
          </h2>
          {actions}
        </header>
      )}
      {title === undefined && actions !== undefined ? (
        <div className="flex justify-end">{actions}</div>
      ) : null}
      {children}
    </section>
  )
}
