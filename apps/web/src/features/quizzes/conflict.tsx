import { useLayoutEffect, useRef, useState } from 'react'
import { Button, ConfirmDialog, StatusMessage } from '../../components/ui'

export type Resolution = 'reload' | 'overwrite'

export function Conflict({
  busy,
  onResolve,
}: {
  busy: boolean
  onResolve: (decision: Resolution) => Promise<void>
}) {
  const [decision, setDecision] = useState<Resolution | null>(null)
  const reload = decision === 'reload'
  const reloadButton = useRef<HTMLButtonElement>(null)
  // The server response is asynchronous. Focus after React has mounted the notice.
  useLayoutEffect(() => {
    reloadButton.current?.focus()
  }, [])
  return (
    <section className="grid gap-3" aria-label="Conflicting changes">
      <StatusMessage tone="error" announcement="polite">
        This quiz changed elsewhere. Your draft is still here.
      </StatusMessage>
      <div className="flex flex-wrap gap-2">
        <Button
          ref={reloadButton}
          compact
          variant="secondary"
          disabled={busy}
          onClick={() => setDecision('reload')}
        >
          Reload latest
        </Button>
        <Button
          compact
          variant="secondary"
          disabled={busy}
          onClick={() => setDecision('overwrite')}
        >
          Overwrite with mine
        </Button>
      </div>
      {decision === null ? null : (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setDecision(null)
            }
          }}
          title={reload ? 'Reload the latest quiz?' : 'Overwrite the saved quiz?'}
          description={
            reload
              ? 'Your local edits will be replaced by the latest saved quiz.'
              : 'Your draft will replace the saved quiz, including changes made elsewhere.'
          }
          confirmLabel={reload ? 'Discard edits and reload' : 'Overwrite with mine'}
          onConfirm={() => onResolve(decision)}
        />
      )}
    </section>
  )
}
