import {
  CHOICE_TEXT_MAX_LENGTH,
  MAX_CHOICES_PER_QUESTION,
  MAX_TIME_LIMIT_SECONDS,
  MIN_CHOICES_PER_QUESTION,
  MIN_TIME_LIMIT_SECONDS,
  QUESTION_TEXT_MAX_LENGTH,
} from '@openquiz/shared'
import { Button, TextField, cn } from '../../components/ui'
import { RemoveField } from './screens'
import { blankChoice, removeChoice } from './draft'
import type { DraftQuestion, FieldErrors } from './draft'

export function focusField(id: string) {
  // A collapsed question (or a new choice) has to render before focusing its field.
  requestAnimationFrame(() => document.getElementById(id)?.focus())
}

export function QuestionFields({
  question: q,
  index,
  errors,
  onChange,
}: {
  question: DraftQuestion
  index: number
  errors: FieldErrors
  onChange: (question: DraftQuestion) => void
}) {
  const base = `questions.${index}`
  const textId = `${base}.text`
  const textError = errors.get(textId)
  const answerId = `${base}.correctChoiceIndex`
  const answerError = errors.get(answerId)
  return (
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <label className="text-label font-semibold text-ink" htmlFor={textId}>
          Question text
        </label>
        <textarea
          id={textId}
          name={textId}
          autoComplete="off"
          rows={2}
          maxLength={QUESTION_TEXT_MAX_LENGTH}
          value={q.text}
          onChange={(event) => onChange({ ...q, text: event.target.value })}
          aria-invalid={textError === undefined ? undefined : true}
          aria-describedby={textError === undefined ? undefined : `${textId}-error`}
          className={cn(
            'min-h-12 w-full resize-y scroll-my-6 rounded-tile border bg-surface px-3 py-2 text-body text-ink focus-visible:-outline-offset-2',
            textError === undefined ? 'border-control' : 'border-danger',
          )}
        />
        {textError === undefined ? null : (
          <p
            id={`${textId}-error`}
            aria-live="polite"
            className="max-w-[56ch] text-pretty text-danger-ink sm:text-small"
          >
            {textError}
          </p>
        )}
      </div>
      <div className="grid gap-3">
        {q.choices.map((choice, i) => {
          const id = `${base}.choices.${i}`
          const letter = String.fromCharCode(65 + i)
          return (
            <div key={choice.key} className="flex items-end gap-2">
              <TextField
                compact
                id={id}
                name={id}
                type="text"
                autoComplete="off"
                label={`Choice ${letter}`}
                value={choice.text}
                maxLength={CHOICE_TEXT_MAX_LENGTH}
                className="min-w-0 flex-1"
                inputClassName="scroll-my-6"
                error={errors.get(id)}
                onChange={(event) =>
                  onChange({
                    ...q,
                    choices: q.choices.map((c) =>
                      c.key === choice.key ? { ...c, text: event.target.value } : c,
                    ),
                  })
                }
              />
              {q.choices.length === MIN_CHOICES_PER_QUESTION ? null : (
                <RemoveField
                  label={`Remove choice ${letter}`}
                  confirmLabel="Remove"
                  description="This choice will be removed from the question."
                  title={
                    choice.text
                      ? `Remove choice ${letter}, “${choice.text}”?`
                      : `Remove choice ${letter}?`
                  }
                  onRemove={() => {
                    onChange(removeChoice(q, i))
                    focusField(`${base}.choices.${Math.min(i, q.choices.length - 2)}`)
                  }}
                />
              )}
            </div>
          )
        })}
        {q.choices.length === MAX_CHOICES_PER_QUESTION ? null : (
          <div>
            <Button
              compact
              variant="secondary"
              onClick={() => {
                onChange({ ...q, choices: [...q.choices, blankChoice()] })
                focusField(`${base}.choices.${q.choices.length}`)
              }}
            >
              Add choice
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
        <fieldset
          aria-describedby={answerError === undefined ? undefined : `${answerId}-error`}
          aria-invalid={answerError === undefined ? undefined : true}
        >
          <legend className="mb-1.5 text-label font-semibold text-ink">Correct answer</legend>
          <div className="flex flex-wrap gap-2">
            {q.choices.map((c, i) => {
              const letter = String.fromCharCode(65 + i)
              return (
                <label
                  key={c.key}
                  className={cn(
                    'flex min-h-12 min-w-12 cursor-pointer md:pointer-fine:not-any-pointer-coarse:min-h-9 items-center justify-center gap-2 rounded-tile border px-3 font-semibold',
                    i === q.correctChoiceIndex
                      ? 'border-success bg-success-soft text-success-ink'
                      : 'border-control',
                  )}
                >
                  <input
                    type="radio"
                    id={i === 0 ? answerId : undefined}
                    name={answerId}
                    value={i}
                    aria-invalid={answerError === undefined ? undefined : true}
                    aria-describedby={answerError === undefined ? undefined : `${answerId}-error`}
                    aria-label={`Choice ${letter} is correct`}
                    checked={i === q.correctChoiceIndex}
                    onChange={() => onChange({ ...q, correctChoiceIndex: i })}
                  />
                  {letter}
                </label>
              )
            })}
          </div>
          {answerError === undefined ? null : (
            <p
              id={`${answerId}-error`}
              aria-live="polite"
              className="mt-1.5 max-w-[56ch] text-pretty text-danger-ink sm:text-small"
            >
              {answerError}
            </p>
          )}
        </fieldset>
        <TextField
          compact
          id={`${base}.timeLimitSeconds`}
          name={`${base}.timeLimitSeconds`}
          autoComplete="off"
          label="Time limit (seconds)"
          type="number"
          inputMode="numeric"
          min={MIN_TIME_LIMIT_SECONDS}
          max={MAX_TIME_LIMIT_SECONDS}
          step={1}
          value={q.timeLimitSeconds}
          className="w-36 max-w-full"
          inputClassName="scroll-my-6 tabular-nums"
          error={errors.get(`${base}.timeLimitSeconds`)}
          onChange={(event) => onChange({ ...q, timeLimitSeconds: event.target.value })}
        />
      </div>
    </div>
  )
}
