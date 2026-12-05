import type { SVGProps } from 'react'
import { cn } from './cn'

export type AnswerChoice = {
  id: string
  label: string
}

export type AnswerTileState = 'idle' | 'selected' | 'correct' | 'wrong' | 'muted'
export type AnswerLayout = 'phone' | 'host'

export type AnswerTilesProps = {
  choices: ReadonlyArray<AnswerChoice>
  layout?: AnswerLayout
  selectedId?: string | null
  /** Set to reveal the answer: the matching tile is marked correct. */
  correctId?: string | null
  onSelect?: (id: string) => void
  disabled?: boolean
  counts?: Readonly<Record<string, number>>
  label?: string
  className?: string
}

const TILE_COLOURS = ['bg-tile-coral', 'bg-tile-amber', 'bg-tile-teal', 'bg-tile-violet'] as const

const STATE_CLASSES: Record<AnswerTileState, string> = {
  idle: '',
  selected: 'ring-4 ring-ink ring-offset-4 ring-offset-canvas',
  correct: 'ring-4 ring-success ring-offset-4 ring-offset-canvas',
  wrong: 'ring-4 ring-danger ring-offset-4 ring-offset-canvas opacity-80',
  muted: 'opacity-40 saturate-50',
}

const STATE_TEXT: Partial<Record<AnswerTileState, string>> = {
  correct: 'Correct answer',
  wrong: 'Your answer, incorrect',
  selected: 'Selected',
}

function SparkIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10Z" />
    </svg>
  )
}

function RingIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="4" />
    </svg>
  )
}

function TriangleIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 3 22 21H2L12 3Z" />
    </svg>
  )
}

function SquareIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" />
    </svg>
  )
}

const TILE_ICONS = [SparkIcon, RingIcon, TriangleIcon, SquareIcon] as const

function CheckIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="m20 6-11 11-5-5"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CrossIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

function DotIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="12" r="5" />
    </svg>
  )
}

function StateMark({ state }: { state: AnswerTileState }) {
  if (state === 'correct') {
    return (
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-on-tile text-success">
        <CheckIcon className="size-4" />
      </span>
    )
  }

  if (state === 'wrong') {
    return (
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-on-tile text-danger">
        <CrossIcon className="size-4" />
      </span>
    )
  }

  if (state === 'selected') {
    return (
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-on-tile text-brand-ink">
        <DotIcon className="size-4" />
      </span>
    )
  }

  return null
}

function stateFor(
  choiceId: string,
  selectedId: string | null | undefined,
  correctId: string | null | undefined,
): AnswerTileState {
  if (correctId !== null && correctId !== undefined) {
    if (choiceId === correctId) {
      return 'correct'
    }
    if (choiceId === selectedId) {
      return 'wrong'
    }
    return 'muted'
  }

  return choiceId === selectedId ? 'selected' : 'idle'
}

type TileContentProps = {
  choice: AnswerChoice
  index: number
  state: AnswerTileState
  layout: AnswerLayout
  count: number | undefined
}

function TileContent({ choice, index, state, layout, count }: TileContentProps) {
  const Icon = TILE_ICONS[index % TILE_ICONS.length] ?? SparkIcon
  const hiddenState = STATE_TEXT[state]

  return (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15">
        <Icon className="size-5" />
      </span>
      <span
        className={cn(
          'min-w-0 flex-1 font-bold leading-tight break-words',
          layout === 'host' ? 'text-heading md:text-title' : 'text-body',
        )}
      >
        {choice.label}
      </span>
      {count === undefined ? null : (
        <span className="rounded-pill bg-black/25 px-2.5 py-1 font-mono text-small tabular-nums">
          {count}
          <span className="sr-only"> answers</span>
        </span>
      )}
      <StateMark state={state} />
      {hiddenState === undefined ? null : <span className="sr-only">{hiddenState}</span>}
    </>
  )
}

/**
 * Four answer tiles that differ in hue and icon, so the choice is never
 * carried by colour alone. Interactive on a phone; a display grid on the
 * host screen when `onSelect` is omitted.
 */
export function AnswerTiles({
  choices,
  layout = 'phone',
  selectedId = null,
  correctId = null,
  onSelect,
  disabled = false,
  counts,
  label = 'Answers',
  className,
}: AnswerTilesProps) {
  const interactive = onSelect !== undefined

  return (
    <ul
      aria-label={label}
      className={cn(
        'grid gap-3',
        layout === 'host' ? 'grid-cols-1 md:grid-cols-2 md:gap-4' : 'grid-cols-2',
        className,
      )}
    >
      {choices.map((choice, index) => {
        const state = stateFor(choice.id, selectedId, correctId)
        const colour = TILE_COLOURS[index % TILE_COLOURS.length] ?? TILE_COLOURS[0]

        return (
          <li
            key={choice.id}
            className={cn('flex', layout === 'host' ? 'min-h-32 md:min-h-40' : 'min-h-24')}
          >
            {interactive ? (
              <button
                type="button"
                aria-pressed={choice.id === selectedId}
                disabled={disabled}
                onClick={() => onSelect(choice.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-tile p-4 text-left text-on-tile shadow-card',
                  'transition-[filter,opacity,transform] duration-150 ease-snap',
                  'enabled:cursor-pointer enabled:hover:brightness-110 enabled:active:translate-y-px',
                  'disabled:cursor-not-allowed',
                  colour,
                  STATE_CLASSES[state],
                )}
              >
                <TileContent
                  choice={choice}
                  index={index}
                  state={state}
                  layout={layout}
                  count={counts?.[choice.id]}
                />
              </button>
            ) : (
              <div
                className={cn(
                  'flex w-full items-center gap-3 rounded-tile p-4 text-on-tile shadow-card',
                  colour,
                  STATE_CLASSES[state],
                )}
              >
                <TileContent
                  choice={choice}
                  index={index}
                  state={state}
                  layout={layout}
                  count={counts?.[choice.id]}
                />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
