import { Link, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { Button, ConfirmDialog, HostScreen, ScreenHeader, StatusMessage } from '../../components/ui'

export function QuizScreen({ children }: { children: ReactNode }) {
  return (
    <HostScreen>
      <div className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-6 wrap-anywhere">
        {children}
      </div>
    </HostScreen>
  )
}

export function LibraryLink() {
  return (
    <Link
      to="/quizzes"
      className="inline-flex min-h-12 items-center self-start text-body md:pointer-fine:not-any-pointer-coarse:min-h-9 sm:text-small font-semibold underline underline-offset-4"
    >
      Your quizzes
    </Link>
  )
}

export function QuizLoading({ title }: { title: string }) {
  return (
    <QuizScreen>
      <ScreenHeader title={title} />
      <StatusMessage tone="loading">Loading…</StatusMessage>
    </QuizScreen>
  )
}

export function QuizLoadError({
  title,
  message,
  back = false,
}: {
  title: string
  message: string
  back?: boolean
}) {
  const router = useRouter()
  return (
    <QuizScreen>
      {back ? <LibraryLink /> : null}
      <ScreenHeader title={title} />
      <StatusMessage tone="error" announcement="polite">
        {message}
      </StatusMessage>
      <div>
        <Button variant="secondary" onClick={() => void router.invalidate()}>
          Try again
        </Button>
      </div>
    </QuizScreen>
  )
}

export function RemoveField({
  label,
  title,
  description,
  confirmLabel,
  disabled,
  onRemove,
}: {
  label: string
  title: string
  description: string
  confirmLabel: string
  disabled?: boolean
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        compact
        variant="ghost"
        aria-label={label}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {confirmLabel}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        onConfirm={onRemove}
      />
    </>
  )
}
