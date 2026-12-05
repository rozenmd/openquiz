import { Link, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useEffect, useId, useRef } from 'react'
import { Button, HostScreen, ScreenHeader, StatusMessage } from '../../components/ui'

export function QuizScreen({ children }: { children: ReactNode }) {
  return (
    <HostScreen>
      <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-6">{children}</div>
    </HostScreen>
  )
}

export function LibraryLink() {
  return (
    <Link
      to="/quizzes"
      className="inline-flex min-h-11 items-center gap-2 self-start text-small font-semibold underline underline-offset-4"
    >
      <span aria-hidden="true">←</span>Your quizzes
    </Link>
  )
}

export function QuizLoading({ title }: { title: string }) {
  return (
    <QuizScreen>
      <ScreenHeader title={title} />
      <StatusMessage>Loading…</StatusMessage>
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
      <StatusMessage tone="error">{message}</StatusMessage>
      <div>
        <Button variant="secondary" onClick={() => void router.invalidate()}>
          Try again
        </Button>
      </div>
    </QuizScreen>
  )
}

/** Native dialog supplies focus trapping, focus return and Escape; Cancel is first. */
export function Confirm({
  title,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string
  cancelLabel: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      className="fixed inset-0 m-auto w-[min(25rem,calc(100%-2rem))] rounded-card border border-line bg-surface p-6 text-ink shadow-lift backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-heading font-bold wrap-anywhere">
        {title}
      </h2>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}
