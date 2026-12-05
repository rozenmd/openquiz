import type { ComponentPropsWithoutRef } from 'react'
import { useId } from 'react'
import { cn } from './cn'

export type TextFieldProps = Omit<ComponentPropsWithoutRef<'input'>, 'id'> & {
  label: string
  error?: string
  hint?: string
  id?: string
  compact?: boolean
  textSize?: 'body' | 'code'
  inputClassName?: string
}

/** Label, input, optional hint and error, wired together for assistive tech. */
export function TextField({
  label,
  error,
  hint,
  id,
  className,
  inputClassName,
  compact = false,
  textSize = 'body',
  name,
  'aria-describedby': externalDescription,
  'aria-invalid': invalid,
  ...props
}: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`
  const hintId = `${inputId}-hint`
  const describedBy =
    [externalDescription, hint === undefined ? null : hintId, error === undefined ? null : errorId]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-label font-semibold text-ink">
        {label}
      </label>
      <input
        {...props}
        id={inputId}
        name={name ?? inputId}
        aria-invalid={error === undefined ? invalid : true}
        aria-describedby={describedBy}
        className={cn(
          'min-h-12 w-full rounded-tile border bg-surface px-4 py-3 text-ink',
          textSize === 'code' ? 'text-code' : 'text-body',
          'placeholder:text-ink-muted disabled:bg-surface-2 disabled:text-ink-muted',
          error === undefined ? 'border-control' : 'border-danger focus:border-danger',
          compact &&
            'md:pointer-fine:not-any-pointer-coarse:min-h-9 md:pointer-fine:not-any-pointer-coarse:py-1',
          compact && textSize === 'body' && 'md:pointer-fine:not-any-pointer-coarse:text-small',
          inputClassName,
        )}
      />
      {hint === undefined ? null : (
        <p id={hintId} className="text-small text-ink-muted">
          {hint}
        </p>
      )}
      <p
        id={errorId}
        aria-live="polite"
        className={cn('text-small font-semibold text-danger-ink', error === undefined && 'sr-only')}
      >
        {error}
      </p>
    </div>
  )
}

export type JoinCodeInputProps = Omit<
  TextFieldProps,
  'value' | 'onChange' | 'label' | 'textSize'
> & {
  value: string
  onChange: (value: string) => void
  label?: string
}

const DIGITS_ONLY = /\D/g

/** Filter before limiting length, so pasting a grouped code keeps all six digits. */
export function JoinCodeInput({
  value,
  onChange,
  label = 'Join code',
  name = 'code',
  inputClassName,
  ...props
}: JoinCodeInputProps) {
  return (
    <TextField
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      {...props}
      name={name}
      textSize="code"
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value.replaceAll(DIGITS_ONLY, '').slice(0, 6))}
      inputClassName={cn('text-center font-mono font-bold tabular-nums', inputClassName)}
    />
  )
}
