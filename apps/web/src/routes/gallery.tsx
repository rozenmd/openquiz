import { PencilSquareIcon, TrashIcon } from '@heroicons/react/20/solid'
import { createFileRoute, notFound } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { AnswerChoice } from '../components/ui'
import {
  AnswerTiles,
  Button,
  ConfirmDialog,
  Countdown,
  EmptyState,
  HostScreen,
  JoinCode,
  JoinCodeInput,
  Leaderboard,
  Panel,
  PhoneScreen,
  PlayerList,
  ScreenHeader,
  StatusMessage,
  TextField,
} from '../components/ui'

export const Route = createFileRoute('/gallery')({
  loader: () => (import.meta.env.DEV ? null : notFound({ throw: true })),
  head: () => ({ meta: [{ title: 'Gallery' }] }),
  component: Gallery,
})

const INITIAL_NICKNAME = 'Ada'
const CHOICES: ReadonlyArray<AnswerChoice> = [
  { id: 'a', label: 'Option A' },
  { id: 'b', label: 'Option B' },
  { id: 'c', label: 'Option C' },
  { id: 'd', label: 'Option D' },
]
const PLAYERS = ['Ada', 'MaximilianMontgomery', 'Linus', 'Mira', 'Noah'] as const
const ENTRIES = [
  { id: 'ada', name: 'Ada', rank: 1, score: 12_800 },
  { id: 'max', name: 'MaximilianMontgomery', rank: 1, score: 12_800 },
  { id: 'linus', name: 'Linus', rank: 3, score: 9800 },
] as const
const SECTIONS = [
  ['buttons', 'Buttons'],
  ['inputs', 'Inputs'],
  ['screens', 'Screen shells'],
  ['answers', 'Answer tiles'],
  ['countdown', 'Countdown'],
  ['players', 'Players'],
  ['leaderboard', 'Leaderboard'],
  ['status', 'Status'],
] as const

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="flex min-w-0 scroll-mt-6 flex-col gap-4"
    >
      <h2 id={`${id}-heading`} className="text-title font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

function EditorSample({
  duration,
  setDuration,
  showCounts,
  setShowCounts,
}: {
  duration: number
  setDuration: (value: number) => void
  showCounts: boolean
  setShowCounts: (value: boolean) => void
}) {
  const [nickname, setNickname] = useState(INITIAL_NICKNAME)
  const [saved, setSaved] = useState(INITIAL_NICKNAME)
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const discardRef = useRef<HTMLButtonElement>(null)
  const [code, setCode] = useState('')
  const [alternateCode, setAlternateCode] = useState('482')
  return (
    <>
      <Section id="buttons" title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button compact size="lg" type="submit" form="nickname-form">
            Save nickname
          </Button>
          <Button
            compact
            variant="secondary"
            startIcon={<PencilSquareIcon />}
            onClick={() => document.getElementById('sample-nickname')?.focus()}
          >
            Edit nickname
          </Button>
          <Button
            compact
            variant="danger"
            ref={discardRef}
            startIcon={<TrashIcon />}
            onClick={() => setConfirming(true)}
          >
            Discard changes
          </Button>
          <Button compact variant="ghost" pending>
            Saving
          </Button>
        </div>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          triggerRef={discardRef}
          title="Discard nickname changes?"
          description="Your unsaved nickname will be lost."
          confirmLabel="Discard changes"
          onConfirm={() => {
            setNickname(saved)
            setInvalid(false)
            setNotice('Changes discarded.')
          }}
        />
        <p role="status" className="text-small text-ink-muted empty:sr-only">
          {notice}
        </p>
      </Section>
      <Section id="inputs" title="Inputs">
        <div className="grid items-start gap-6 sm:grid-cols-2">
          <form
            id="nickname-form"
            className="w-full max-w-80"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              if (!nickname.trim()) {
                setInvalid(true)
                document.getElementById('sample-nickname')?.focus()
                return
              }
              setSaved(nickname)
              setNotice('Nickname saved.')
            }}
          >
            <TextField
              compact
              id="sample-nickname"
              label="Nickname"
              name="nickname"
              autoComplete="nickname"
              placeholder="Nickname"
              hint="Up to 20 characters"
              maxLength={20}
              value={nickname}
              onChange={(event) => {
                setNickname(event.target.value)
                setInvalid(false)
                setNotice('')
              }}
              error={invalid ? 'Enter a nickname.' : undefined}
            />
          </form>
          <div className="flex w-full max-w-80 flex-col gap-2">
            <label htmlFor="round-duration" className="text-label font-semibold">
              Round duration
            </label>
            <select
              name="duration"
              id="round-duration"
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value))}
              className="min-h-12 rounded-tile border border-control bg-surface px-3 text-body text-ink"
            >
              <option value={5}>5 seconds</option>
              <option value={20}>20 seconds</option>
              <option value={60}>60 seconds</option>
            </select>
            <label
              className="flex min-h-12 cursor-pointer items-center gap-3 text-small"
              htmlFor="show-counts"
            >
              <input
                id="show-counts"
                type="checkbox"
                name="showCounts"
                checked={showCounts}
                onChange={(event) => setShowCounts(event.target.checked)}
              />
              Show answer counts
            </label>
          </div>
          <JoinCodeInput
            className="w-full max-w-80"
            value={code}
            onChange={setCode}
            hint="Six digits"
          />
          <JoinCodeInput
            className="w-full max-w-80"
            label="Room code"
            name="roomCode"
            value={alternateCode}
            onChange={setAlternateCode}
            error={alternateCode.length === 6 ? undefined : 'Enter all six digits.'}
          />
        </div>
      </Section>
    </>
  )
}

function AnswerSample({ showCounts }: { showCounts: boolean }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(false)
  return (
    <Section id="answers" title="Answer tiles">
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <h3 className="text-heading font-semibold">Player choices</h3>
          <AnswerTiles
            choices={CHOICES}
            label="Player answers"
            selectedId={selected}
            correctId={revealed ? 'b' : null}
            disabled={revealed}
            onSelect={setSelected}
          />
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setRevealed(true)} disabled={revealed}>
              Reveal answer
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setRevealed(false)
                setSelected(null)
              }}
            >
              Reset
            </Button>
          </div>
          <StatusMessage
            tone={revealed && selected !== 'b' ? 'error' : revealed ? 'success' : 'neutral'}
            announcement="polite"
          >
            {revealed
              ? selected === 'b'
                ? 'Correct answer.'
                : 'The correct answer is B.'
              : 'Select an answer.'}
          </StatusMessage>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <h3 className="text-heading font-semibold">Host results</h3>
          <AnswerTiles
            label="Host answers"
            layout="host"
            choices={CHOICES}
            correctId="b"
            counts={showCounts ? { a: 3, b: 12, c: 5, d: 1 } : undefined}
          />
        </div>
      </div>
    </Section>
  )
}

function Gallery() {
  const [theme, setTheme] = useState<'System' | 'Light' | 'Dark'>('System')
  const [duration, setDuration] = useState(20)
  const [showCounts, setShowCounts] = useState(true)
  const [round, setRound] = useState(() => ({ endsAt: Date.now() + 20_000, totalMs: 20_000 }))
  useEffect(() => {
    const root = document.documentElement
    root.dataset.hydrated = 'true'
    if (theme !== 'System') {
      root.dataset.theme = theme.toLowerCase()
    }
    return () => {
      delete root.dataset.theme
      delete root.dataset.hydrated
    }
  }, [theme])
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-12 px-safe pt-safe pb-safe">
      <ScreenHeader
        title="Gallery"
        eyebrow="Components"
        actions={
          <div role="group" aria-label="Theme" className="flex flex-wrap gap-1">
            {(['System', 'Light', 'Dark'] as const).map((option) => (
              <Button
                key={option}
                variant={theme === option ? 'secondary' : 'ghost'}
                aria-pressed={theme === option}
                onClick={() => setTheme(option)}
                className="aria-pressed:underline aria-pressed:underline-offset-4"
              >
                {option}
              </Button>
            ))}
          </div>
        }
      />
      <nav aria-label="Sections" className="flex flex-wrap gap-x-4 text-small font-medium">
        {SECTIONS.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            className="inline-flex min-h-12 min-w-12 items-center underline underline-offset-4"
          >
            {label}
          </a>
        ))}
      </nav>
      <EditorSample
        duration={duration}
        setDuration={setDuration}
        showCounts={showCounts}
        setShowCounts={setShowCounts}
      />
      <Section id="screens" title="Screen shells">
        <div className="grid items-start gap-6 md:grid-cols-2">
          <Panel tone="quiet">
            <PhoneScreen as="div" className="min-h-0">
              <ScreenHeader title="Player screen" headingLevel={2} />
              <StatusMessage>Reconnecting. Answers are paused.</StatusMessage>
              <AnswerTiles
                label="Last round"
                choices={CHOICES.slice(0, 2)}
                disabled
                onSelect={() => undefined}
              />
            </PhoneScreen>
          </Panel>
          <Panel tone="quiet">
            <HostScreen as="div" className="min-h-0">
              <ScreenHeader title="Host screen" headingLevel={2} />
              <JoinCode code="482913" size="lg" />
            </HostScreen>
          </Panel>
        </div>
      </Section>
      <AnswerSample showCounts={showCounts} />
      <Section id="countdown" title="Countdown">
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col items-start gap-3">
            <Countdown {...round} size="lg" />
            <Button
              variant="secondary"
              onClick={() =>
                setRound({ endsAt: Date.now() + duration * 1000, totalMs: duration * 1000 })
              }
            >
              Restart timer
            </Button>
          </div>
          <Countdown endsAt={0} totalMs={0} size="lg" label="Ended round" />
        </div>
      </Section>
      <div id="players" className="grid scroll-mt-6 gap-6 sm:grid-cols-2">
        <PlayerList players={PLAYERS} />
        <PlayerList label="Lobby" players={[]} />
      </div>
      <div id="leaderboard" className="grid scroll-mt-6 gap-6 sm:grid-cols-2">
        <Leaderboard entries={ENTRIES} highlightId="ada" />
        <Leaderboard entries={[]} label="Next round" />
      </div>
      <Section id="status" title="Status and empty states">
        <StatusMessage tone="loading">Loading scores…</StatusMessage>
        <StatusMessage tone="success">Answer received.</StatusMessage>
        <StatusMessage tone="error" announcement="polite">
          Incorrect answer.
        </StatusMessage>
        <StatusMessage tone="error">Room closed. Join a new game.</StatusMessage>
        <EmptyState label="No questions yet" />
      </Section>
    </main>
  )
}
