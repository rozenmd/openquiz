import { cn } from './cn'

export type JoinCodeProps = {
  code: string
  label?: string
  size?: 'md' | 'lg'
  className?: string
}

/**
 * Large join code, grouped in threes for reading aloud. Screen readers hear
 * the digits individually instead of one large number.
 */
export function JoinCode({ code, label = 'Join code', size = 'md', className }: JoinCodeProps) {
  const digits = code.replaceAll(/\D/g, '')
  const groups = digits.match(/.{1,3}/g) ?? []

  return (
    <div className={cn('flex flex-col items-center gap-1', className)}>
      <p className="text-label font-semibold text-ink-muted">{label}</p>
      <p
        className={cn(
          'max-w-full font-mono font-bold text-ink tabular-nums',
          size === 'lg' ? 'text-code' : 'text-title',
        )}
      >
        <span aria-hidden="true" className="flex flex-wrap justify-center gap-x-[0.5ch]">
          {groups.map((group, index) => (
            <span key={`${index}-${group}`}>{group}</span>
          ))}
        </span>
        <span className="sr-only">{digits.split('').join(' ')}</span>
      </p>
    </div>
  )
}
