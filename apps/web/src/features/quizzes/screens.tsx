import { Link, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button, HostScreen, ScreenHeader, StatusMessage } from '../../components/ui'

export function QuizScreen({ children }: { children: ReactNode }) {
  return (
    <HostScreen>
      <div className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-6">{children}</div>
    </HostScreen>
  )
}

export function LibraryLink() {
  return (
    <Link
      to="/quizzes"
      className="inline-flex min-h-12 items-center self-start text-body sm:min-h-9 sm:text-small font-semibold underline underline-offset-4"
    >
      Your quizzes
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
    const trigger = document.querySelector<HTMLElement>(':focus')
    element?.showModal()
    return () => {
      element?.close()
      if (trigger?.isConnected) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(25rem,calc(100%-2rem))] rounded-card border border-ink/15 bg-surface p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={titleId} className="text-heading font-semibold text-balance wrap-anywhere">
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

export function RemoveField({
  label,
  title,
  confirmLabel,
  disabled,
  onRemove,
}: {
  label: string
  title: string
  confirmLabel: string
  disabled?: boolean
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="ghost" aria-label={label} disabled={disabled} onClick={() => setOpen(true)}>
        {confirmLabel}
      </Button>
      {open ? (
        <Confirm
          title={title}
          cancelLabel="Cancel"
          confirmLabel={confirmLabel}
          onCancel={() => setOpen(false)}
          onConfirm={() => {
            setOpen(false)
            onRemove()
          }}
        />
      ) : null}
    </>
  )
}
