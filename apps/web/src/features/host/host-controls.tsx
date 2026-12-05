import type { ClientMessage } from '@openquiz/shared'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui'
import type { RoomConnectionSnapshot } from '../../lib/use-room-connection'

type Command = Extract<ClientMessage['type'], 'host.start' | 'host.advance' | 'host.end'>

type Request = {
  command: Command
  phaseKey: string
  errorAtSend: RoomConnectionSnapshot['error']
}

/** A roster/count update is not an acknowledgement. Wait for a phase change or a new error. */
export function useHostControls(
  phaseKey: string,
  ready: boolean,
  { error, send }: Pick<RoomConnectionSnapshot, 'error' | 'send'>,
) {
  const [pending, setPending] = useState<Request | null>(null)
  if (
    pending !== null &&
    (!ready || pending.phaseKey !== phaseKey || pending.errorAtSend !== error)
  ) {
    setPending(null)
  }

  // A local room can acknowledge Next between the two clicks of a double-click.
  // Keep a short interlock across phases so that second click can't advance again.
  const locked = useRef(false)
  const [cooldown, setCooldown] = useState(false)
  useEffect(() => {
    if (!cooldown) {
      return
    }
    const timer = window.setTimeout(() => {
      locked.current = false
      setCooldown(false)
    }, 600)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const disabled = !ready || pending !== null || cooldown
  return {
    disabled,
    pending: pending?.command,
    perform(command: Command) {
      if (!disabled && !locked.current && send({ type: command })) {
        locked.current = true
        setCooldown(true)
        setPending({ phaseKey, command, errorAtSend: error })
      }
    },
  }
}

export type HostControls = ReturnType<typeof useHostControls>

export function EndGame({ controls }: { controls: HostControls }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <Button
        size="lg"
        variant="ghost"
        disabled={controls.disabled}
        onClick={() => dialog.current?.showModal()}
      >
        {controls.pending === 'host.end' ? 'Ending…' : 'End game'}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="end-game-title"
        className="fixed inset-0 m-auto max-w-[calc(100%-3rem)] rounded-card border border-line bg-surface p-6 text-ink backdrop:bg-ink/60"
      >
        <h2 id="end-game-title" className="text-title font-semibold tracking-tight text-balance">
          End game?
        </h2>
        <p className="mt-2 max-w-[36ch] text-body text-pretty text-ink-muted">
          Ending now skips any remaining questions. This game cannot be resumed.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button size="lg" variant="secondary" onClick={() => dialog.current?.close()}>
            Keep playing
          </Button>
          <Button
            size="lg"
            variant="danger"
            disabled={controls.disabled}
            onClick={() => {
              dialog.current?.close()
              controls.perform('host.end')
            }}
          >
            End game
          </Button>
        </div>
      </dialog>
    </>
  )
}
