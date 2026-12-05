import type { ReactNode } from 'react'
import { PhoneScreen, StatusMessage } from '../../components/ui'

export const secondaryLink =
  'inline-flex min-h-11 items-center justify-center self-center px-4 text-small font-semibold underline underline-offset-4'

export function PlayerFrame({ code, children }: { code?: string; children: ReactNode }) {
  return (
    <PhoneScreen>
      <header className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
        <span className="text-heading font-extrabold tracking-tight">openquiz</span>
        {code === undefined ? null : (
          <span className="font-mono text-small font-semibold tabular-nums text-ink-muted">
            <span className="sr-only">Game code </span>
            {code.slice(0, 3)} {code.slice(3)}
          </span>
        )}
      </header>
      {children}
    </PhoneScreen>
  )
}

export function OtherCodeLink() {
  return (
    <a className={secondaryLink} href="/">
      Use another code
    </a>
  )
}

export function RoomUnavailable({ message }: { message: string }) {
  return (
    <PlayerFrame>
      <section className="my-auto flex flex-col gap-4">
        <h1 className="text-title font-extrabold">Can’t join game</h1>
        <StatusMessage tone="error">{message}</StatusMessage>
        <OtherCodeLink />
      </section>
    </PlayerFrame>
  )
}
