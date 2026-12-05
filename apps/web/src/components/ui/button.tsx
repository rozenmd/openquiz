import { ArrowPathIcon } from '@heroicons/react/20/solid'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { cn } from './cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'lg'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border-control bg-brand text-brand-ink enabled:hover:underline enabled:hover:underline-offset-4',
  secondary: 'border-control bg-surface text-ink enabled:hover:bg-surface-2',
  ghost: 'border-transparent bg-transparent text-ink enabled:hover:bg-surface-2',
  danger: 'border-control bg-transparent text-danger-ink enabled:hover:bg-danger-soft',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: '[--target:3rem] [--editor-target:1.875rem] [--side:1rem]',
  lg: '[--target:3.5rem] [--editor-target:2.375rem] [--side:1.25rem]',
}

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  pending?: boolean
  compact?: boolean
  startIcon?: ReactNode
  endIcon?: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  pending = false,
  compact = false,
  startIcon,
  endIcon,
  children,
  disabled,
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  const leading = pending ? (
    <ArrowPathIcon className="size-5 motion-safe:animate-spin" />
  ) : (
    startIcon
  )
  return (
    <button
      {...props}
      type={type === 'submit' ? 'submit' : type === 'reset' ? 'reset' : 'button'}
      disabled={disabled || pending}
      aria-busy={pending || props['aria-busy']}
      className={cn(
        'inline-flex min-h-(--target) min-w-(--target) items-center justify-center gap-2 rounded-pill border text-small leading-5 font-semibold',
        '[--pad:calc((var(--target)-1.25rem-2px)/2)] py-(--pad)',
        leading ? 'ps-(--pad)' : 'ps-(--side)',
        endIcon ? 'pe-(--pad)' : 'pe-(--side)',
        disabled || pending
          ? 'cursor-not-allowed border-control bg-surface-2 text-ink-muted'
          : VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        compact && 'md:pointer-fine:not-any-pointer-coarse:[--target:var(--editor-target)]',
        fullWidth && 'w-full',
        className,
      )}
    >
      {leading && (
        <span aria-hidden="true" className="inline-flex size-5 shrink-0">
          {leading}
        </span>
      )}
      {children}
      {endIcon && (
        <span aria-hidden="true" className="inline-flex size-5 shrink-0">
          {endIcon}
        </span>
      )}
    </button>
  )
}
