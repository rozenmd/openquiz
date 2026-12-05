import type { ComponentPropsWithoutRef } from 'react'
import { cn } from './cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'lg'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'border-brand bg-brand text-brand-ink hover:brightness-95',
  secondary: 'border-line bg-surface text-ink hover:bg-surface-2',
  ghost: 'border-transparent bg-transparent text-ink hover:bg-surface-2',
  danger: 'border-danger bg-danger text-on-tile hover:brightness-110',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: 'min-h-11 px-5 text-body',
  lg: 'min-h-14 px-7 text-heading',
}

export type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
}

/**
 * Tap target is at least 44px tall in every variant. `type` defaults to
 * `button` so buttons inside forms never submit by accident; pass
 * `type="submit"` through the normal button props when you need it.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-pill border-2 text-center font-semibold',
        'transition-[background-color,color,filter,transform] duration-150 ease-snap',
        'active:enabled:translate-y-px disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    />
  )
}
