import type { ReactNode } from 'react'
import { PhoneScreen, StatusMessage } from '../../components/ui'

export const secondaryLink =
  'inline-flex min-h-12 items-center justify-center self-center px-4 text-body sm:text-small font-semibold underline underline-offset-4'

export function PlayerFrame({ code, children }: { code?: string; children: ReactNode }) {
  return (
    <PhoneScreen className="player-frame grid-rows-[1fr]">
      <div className="flex min-w-0 flex-col gap-6">
        <header className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
          <p className="text-heading font-semibold tracking-tight">openquiz</p>
          {code === undefined ? null : (
            <p className="font-mono text-body sm:text-small font-semibold tabular-nums text-ink-muted">
              <span className="sr-only">Game code </span>
              {code.slice(0, 3)} {code.slice(3)}
            </p>
          )}
        </header>
        {children}
      </div>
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
        <h1 className="max-w-[24ch] text-title font-semibold text-balance">Can’t join game</h1>
        <StatusMessage tone="error">{message}</StatusMessage>
        <OtherCodeLink />
      </section>
    </PlayerFrame>
  )
}
