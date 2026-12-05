import type { RefObject } from 'react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from './button'
import { cn } from './cn'

export type ConfirmDialogProps = {
  open: boolean
  className?: string
  triggerRef?: RefObject<HTMLElement | null>
  onOpenChange: (open: boolean) => void
  title: string
  /** State which item or data the action will remove. */
  description: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void | Promise<void>
}

export function ConfirmDialog({
  open,
  className,
  onOpenChange,
  triggerRef,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
}: ConfirmDialogProps) {
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const busyRef = useRef(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!open || !dialog) {
      return
    }
    const trigger = triggerRef?.current ?? document.querySelector<HTMLElement>(':focus')
    dialog.showModal()
    cancelRef.current?.focus()
    return () => {
      dialog.close()
      if (trigger?.isConnected) {
        trigger.focus()
      }
      setFailed(false)
    }
  }, [open, triggerRef])

  async function confirm() {
    const dialog = dialogRef.current
    if (busyRef.current || !dialog?.open) {
      return
    }
    busyRef.current = true
    cancelRef.current?.focus()
    setPending(true)
    setFailed(false)
    try {
      await onConfirm()
      // A dismissed operation must not close a subsequently opened dialog.
      if (dialog.open) {
        onOpenChange(false)
      }
    } catch {
      if (dialog.open) {
        setFailed(true)
      }
    } finally {
      busyRef.current = false
      setPending(false)
    }
  }

  if (!open) {
    return null
  }
  function cancel() {
    setFailed(false)
    onOpenChange(false)
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      className={cn(
        'm-auto w-[min(28rem,calc(100%-2rem))] flex-col gap-4 rounded-card border border-line bg-surface p-5 text-ink open:flex backdrop:bg-black/50',
        className,
      )}
      onCancel={(event) => {
        event.preventDefault()
        cancel()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') {
          return
        }
        // These are the only two focusable controls; pending leaves only the dismiss action available.
        event.preventDefault()
        const target =
          document.activeElement === cancelRef.current && !pending ? confirmRef : cancelRef
        target.current?.focus()
      }}
    >
      <h2 id={`${id}-title`} className="text-heading font-semibold">
        {title}
      </h2>
      <p id={`${id}-description`} className="text-body text-ink-muted">
        {description}
      </p>
      {failed && (
        <p role="alert" className="text-small text-danger-ink">
          The action failed. Try again.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" ref={cancelRef} variant="secondary" onClick={cancel}>
          {pending ? 'Close' : cancelLabel}
        </Button>
        <Button
          type="button"
          ref={confirmRef}
          variant="danger"
          className="enabled:border-transparent enabled:bg-danger enabled:text-on-danger enabled:hover:bg-danger enabled:hover:underline enabled:hover:underline-offset-4"
          pending={pending}
          onClick={() => void confirm()}
        >
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}
