import { CheckCircleIcon, CursorArrowRaysIcon, XCircleIcon } from '@heroicons/react/20/solid'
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

const TILE_COLOURS = [
  'bg-tile-coral text-on-coral',
  'bg-tile-amber text-on-amber',
  'bg-tile-teal text-on-teal',
  'bg-tile-violet text-on-violet',
] as const

const FEEDBACK = {
  correct: {
    icon: CheckCircleIcon,
    text: 'Correct answer',
    colour: 'bg-success-soft text-success-ink',
  },
  wrong: {
    icon: XCircleIcon,
    text: 'Your answer, incorrect',
    colour: 'bg-danger-soft text-danger-ink',
  },
  selected: { icon: CursorArrowRaysIcon, text: 'Selected', colour: 'bg-brand text-brand-ink' },
} as const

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
  const feedback = state === 'idle' || state === 'muted' ? null : FEEDBACK[state]

  return (
    <>
      <span className="flex w-full flex-wrap items-center justify-between gap-2">
        <Icon className={cn('size-10 shrink-0', layout === 'host' && '@lg:size-16')} />
        {count !== undefined && (
          <span className="font-mono text-body font-bold tabular-nums">
            {count}
            <span className="sr-only"> answers</span>
          </span>
        )}
      </span>
      <span
        className={cn(
          'w-full font-bold leading-tight wrap-anywhere',
          layout === 'host' ? 'text-heading @lg:text-title' : 'text-body',
        )}
      >
        {choice.label}
      </span>
      {feedback !== null && (
        <span
          className={cn(
            'inline-flex max-w-full items-start gap-1 rounded-lg px-2 py-1 text-small font-semibold',
            feedback.colour,
          )}
        >
          <feedback.icon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 wrap-anywhere">{feedback.text}</span>
        </span>
      )}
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
    <div className={cn('@container', className)}>
      <ul
        role="list"
        aria-label={label}
        className={cn(
          'grid auto-rows-fr gap-3',
          layout === 'host' ? '@md:grid-cols-2 @md:gap-4' : '@xs:grid-cols-2',
        )}
      >
        {choices.map((choice, index) => {
          const state = stateFor(choice.id, selectedId, correctId)
          const tileClass = cn(
            'flex w-full min-w-0 flex-col items-start justify-center gap-2 rounded-tile p-3 text-left',
            layout === 'host' ? 'min-h-28 @lg:min-h-40 @lg:gap-4 @lg:p-5' : 'min-h-28',
            TILE_COLOURS[index % TILE_COLOURS.length],
          )
          const content = (
            <TileContent
              choice={choice}
              index={index}
              state={state}
              layout={layout}
              count={counts?.[choice.id]}
            />
          )
          return (
            <li key={choice.id} className="flex min-w-0">
              {interactive ? (
                <button
                  type="button"
                  aria-pressed={choice.id === selectedId}
                  disabled={disabled}
                  onClick={() => onSelect(choice.id)}
                  className={cn(tileClass, 'enabled:cursor-pointer disabled:cursor-not-allowed')}
                >
                  {content}
                </button>
              ) : (
                <div className={tileClass}>{content}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
