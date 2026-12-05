import type { ComponentPropsWithoutRef } from 'react'
import { useId } from 'react'
import { cn } from './cn'

export type TextFieldProps = Omit<ComponentPropsWithoutRef<'input'>, 'id'> & {
  label: string
  error?: string
  hint?: string
  id?: string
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
  ...props
}: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`
  const hintId = `${inputId}-hint`
  const describedBy =
    [hint === undefined ? null : hintId, error === undefined ? null : errorId]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={inputId}
        className="text-label font-semibold uppercase tracking-[0.09em] text-ink-muted"
      >
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy}
        className={cn(
          'min-h-12 w-full rounded-tile border-2 bg-surface px-4 py-3 text-body text-ink',
          'placeholder:text-ink-muted/70',
          error === undefined
            ? 'border-line focus:border-ink'
            : 'border-danger focus:border-danger',
          inputClassName,
        )}
        {...props}
      />
      {hint === undefined ? null : (
        <p id={hintId} className="text-small text-ink-muted">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={errorId} role="alert" className="text-small font-semibold text-danger-ink">
          {error}
        </p>
      )}
    </div>
  )
}

export type JoinCodeInputProps = {
  value: string
  onChange: (value: string) => void
  label?: string
  error?: string
  hint?: string
  disabled?: boolean
}

const DIGITS_ONLY = /\D/g

/** Large six-digit join-code field with a numeric phone keypad. */
export function JoinCodeInput({
  value,
  onChange,
  label = 'Join code',
  error,
  hint,
  disabled = false,
}: JoinCodeInputProps) {
  return (
    <TextField
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value.replaceAll(DIGITS_ONLY, '').slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]*"
      maxLength={6}
      disabled={disabled}
      error={error}
      hint={hint}
      inputClassName="text-center font-mono text-code font-bold tabular-nums"
    />
  )
}
