import { useState } from 'react'
import { Button, ConfirmDialog, StatusMessage } from '../../components/ui'

export type Resolution = 'reload' | 'overwrite'

export function Conflict({
  busy,
  dirty,
  onResolve,
}: {
  busy: boolean
  dirty: boolean
  onResolve: (decision: Resolution) => Promise<void>
}) {
  const [decision, setDecision] = useState<Resolution | null>(null)
  const reload = decision === 'reload'
  return (
    <section className="grid gap-3" aria-label="Conflicting changes">
      <StatusMessage tone="error" announcement="polite">
        This quiz changed elsewhere. Your edits haven’t been saved.
      </StatusMessage>
      <div className="flex flex-wrap gap-2">
        <Button compact variant="secondary" disabled={busy} onClick={() => setDecision('reload')}>
          Reload latest
        </Button>
        <Button
          compact
          variant="secondary"
          disabled={busy || !dirty}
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
