import { createFileRoute, notFound } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import type { AnswerChoice } from '../components/ui'
import {
  AnswerTiles,
  Button,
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
  // Development-only: a production build answers this route with a 404.
  loader: () => (import.meta.env.DEV ? null : notFound()),
  head: () => ({
    meta: [{ title: 'Gallery' }],
  }),
  component: Gallery,
})

const CHOICES: ReadonlyArray<AnswerChoice> = [
  { id: 'a', label: 'Option A' },
  { id: 'b', label: 'Option B' },
  { id: 'c', label: 'Option C' },
  { id: 'd', label: 'Option D' },
]

const PLAYERS = ['Ada', 'Grace', 'Linus', 'Mira', 'Noah'] as const

const ENTRIES = [
  { id: 'ada', name: 'Ada', score: 12_800 },
  { id: 'grace', name: 'Grace', score: 11_450 },
  { id: 'linus', name: 'Linus', score: 9800 },
  { id: 'mira', name: 'Mira', score: 7300 },
] as const

type Theme = 'system' | 'light' | 'dark'

function useTheme() {
  const [theme, setTheme] = useState<Theme>('system')

  useEffect(() => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme')
      return
    }

    document.documentElement.dataset.theme = theme
  }, [theme])

  return { theme, setTheme }
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex scroll-mt-6 flex-col gap-4">
      <h2 id={`${id}-heading`} className="text-title font-extrabold">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Gallery() {
  const { theme, setTheme } = useTheme()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [code, setCode] = useState('')
  const [endsAt, setEndsAt] = useState(() => Date.now() + 20_000)

  // Lets the browser tests wait for hydration instead of racing the click.
  useEffect(() => {
    document.documentElement.dataset.hydrated = 'true'
  }, [])

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-12 px-safe pt-safe pb-safe">
      <ScreenHeader
        title="Gallery"
        eyebrow="UI components"
        actions={
          <div role="group" aria-label="Theme" className="flex gap-2">
            {(['system', 'light', 'dark'] as const).map((option) => (
              <Button
                key={option}
                size="md"
                variant={theme === option ? 'primary' : 'secondary'}
                aria-pressed={theme === option}
                onClick={() => setTheme(option)}
                className="capitalize"
              >
                {option}
              </Button>
            ))}
          </div>
        }
      />

      <nav
        aria-label="Sections"
        className="flex flex-wrap gap-x-5 gap-y-2 text-small font-semibold"
      >
        {[
          ['screens', 'Screen shells'],
          ['buttons', 'Buttons'],
          ['inputs', 'Inputs'],
          ['panels', 'Panels'],
          ['answers', 'Answer tiles'],
          ['countdown', 'Countdown'],
          ['join-code', 'Join code'],
          ['players', 'Players'],
          ['leaderboard', 'Leaderboard'],
          ['status', 'Status'],
        ].map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            className="underline decoration-ink/40 decoration-2 underline-offset-4 hover:decoration-ink"
          >
            {label}
          </a>
        ))}
      </nav>

      <Section id="screens" title="Screen shells">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-72 overflow-hidden rounded-card border border-line bg-canvas [&>div]:min-h-0">
            <PhoneScreen as="div">
              <ScreenHeader title="Phone screen" headingLevel={2} />
              <Button fullWidth>Primary</Button>
              <StatusMessage>Waiting</StatusMessage>
            </PhoneScreen>
          </div>
          <div className="h-72 overflow-hidden rounded-card border border-line bg-canvas [&>div]:min-h-0">
            <HostScreen as="div">
              <ScreenHeader title="Host screen" headingLevel={2} />
              <JoinCode code="482913" />
            </HostScreen>
          </div>
        </div>
      </Section>

      <Section id="buttons" title="Buttons">
        <Panel title="Variants">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Panel>
        <Panel title="Sizes">
          <div className="flex flex-wrap items-center gap-3">
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
            <Button size="md" fullWidth>
              Full width
            </Button>
          </div>
        </Panel>
      </Section>

      <Section id="inputs" title="Inputs">
        <div className="grid gap-6 md:grid-cols-2">
          <TextField label="Nickname" hint="Up to 16 characters" defaultValue="Ada" />
          <TextField
            label="Nickname"
            error="Choose a nickname"
            defaultValue=""
            aria-describedby={undefined}
          />
        </div>
        <Panel title="Join code">
          <div className="flex flex-col gap-4">
            <JoinCodeInput value={code} onChange={setCode} hint="Six digits" />
            <StatusMessage tone="neutral">Digits: {code.length}</StatusMessage>
          </div>
        </Panel>
      </Section>

      <Section id="panels" title="Panels">
        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Default panel">
            <StatusMessage tone="success">Saved</StatusMessage>
          </Panel>
          <Panel title="Quiet panel" tone="quiet">
            <StatusMessage>Waiting for players</StatusMessage>
          </Panel>
          <Panel title="Brand panel" tone="brand" actions={<Button size="md">Action</Button>}>
            <JoinCode code="482913" />
          </Panel>
        </div>
      </Section>

      <Section id="answers" title="Answer tiles">
        <Panel title="Phone, interactive">
          <div className="flex flex-col gap-4">
            <AnswerTiles
              choices={CHOICES}
              selectedId={selectedId}
              correctId={revealed ? 'b' : null}
              disabled={revealed}
              onSelect={setSelectedId}
            />
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => setRevealed(true)}>
                Reveal answer
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setSelectedId(null)
                  setRevealed(false)
                }}
              >
                Reset
              </Button>
            </div>
            <StatusMessage tone={revealed ? 'success' : 'neutral'}>
              {revealed ? 'Correct answer is B' : 'Select an answer'}
            </StatusMessage>
          </div>
        </Panel>
        <Panel title="Host, results">
          <AnswerTiles
            layout="host"
            choices={CHOICES}
            correctId="b"
            counts={{ a: 3, b: 12, c: 5, d: 1 }}
          />
        </Panel>
        <Panel title="Phone, disabled">
          <AnswerTiles choices={CHOICES} disabled onSelect={() => undefined} />
        </Panel>
      </Section>

      <Section id="countdown" title="Countdown">
        <div className="grid gap-6 md:grid-cols-2">
          <Panel title="Running">
            <div className="flex flex-col gap-4">
              <Countdown key={endsAt} endsAt={endsAt} totalMs={20_000} size="lg" />
              <Button variant="secondary" onClick={() => setEndsAt(Date.now() + 20_000)}>
                Restart timer
              </Button>
            </div>
          </Panel>
          <Panel title="Ended">
            <Countdown endsAt={0} totalMs={0} size="lg" label="Ended round" />
          </Panel>
        </div>
      </Section>

      <Section id="join-code" title="Join code">
        <Panel>
          <div className="flex flex-col items-center gap-8">
            <JoinCode code="482913" size="lg" />
            <JoinCode code="482913" />
          </div>
        </Panel>
      </Section>

      <Section id="players" title="Players">
        <div className="grid gap-6 md:grid-cols-2">
          <PlayerList players={PLAYERS} />
          <PlayerList players={[]} />
        </div>
      </Section>

      <Section id="leaderboard" title="Leaderboard">
        <div className="grid gap-6 md:grid-cols-2">
          <Leaderboard entries={ENTRIES} highlightId="ada" />
          <Leaderboard entries={[]} />
        </div>
      </Section>

      <Section id="status" title="Status and empty states">
        <div className="flex flex-col gap-3">
          <StatusMessage>Waiting for players</StatusMessage>
          <StatusMessage tone="success">Correct</StatusMessage>
          <StatusMessage tone="error">Connection lost</StatusMessage>
          <EmptyState
            label="No players yet"
            action={<Button variant="secondary">Refresh</Button>}
          />
        </div>
      </Section>
    </main>
  )
}
