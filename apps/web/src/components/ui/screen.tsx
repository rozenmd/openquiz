import type { ReactNode } from 'react'
import { cn } from './cn'

type ScreenShellProps = {
  children: ReactNode
  className?: string
  as?: 'main' | 'div'
}

/**
 * Phone-first page shell: full dynamic viewport height, safe-area padding,
 * one readable column. Renders <main> unless `as="div"` is needed for a demo.
 */
export function PhoneScreen({ children, className, as: Tag = 'main' }: ScreenShellProps) {
  return (
    <Tag
      className={cn(
        'grid min-h-dvh w-full grid-cols-[minmax(0,30rem)] content-start justify-center gap-6 px-safe pt-safe pb-safe',
        className,
      )}
    >
      {children}
    </Tag>
  )
}

/**
 * Big-screen host shell: wide, centred, roomy padding. Renders <main> unless
 * `as="div"` is needed for a demo.
 */
export function HostScreen({ children, className, as: Tag = 'main' }: ScreenShellProps) {
  return (
    <Tag
      className={cn(
        'grid min-h-dvh w-full grid-cols-[minmax(0,90rem)] content-start justify-center gap-6 px-safe pt-safe pb-safe md:gap-10 md:p-12',
        className,
      )}
    >
      {children}
    </Tag>
  )
}

export type ScreenHeaderProps = {
  title: string
  eyebrow?: string
  actions?: ReactNode
  headingLevel?: 1 | 2
  className?: string
}

export function ScreenHeader({
  title,
  eyebrow,
  actions,
  headingLevel = 1,
  className,
}: ScreenHeaderProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2'

  return (
    <header className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        {eyebrow === undefined ? null : (
          <p className="max-w-[56ch] text-label wrap-anywhere">{eyebrow}</p>
        )}
        <Heading className="max-w-[32ch] text-title font-semibold text-balance wrap-anywhere">
          {title}
        </Heading>
      </div>
      {actions}
    </header>
  )
}
