import {
  CHOICE_TEXT_MAX_LENGTH,
  MAX_CHOICES_PER_QUESTION,
  MAX_TIME_LIMIT_SECONDS,
  MIN_CHOICES_PER_QUESTION,
  MIN_TIME_LIMIT_SECONDS,
  QUESTION_TEXT_MAX_LENGTH,
} from '@openquiz/shared'
import { Button, TextField, cn } from '../../components/ui'
import { removeChoice } from './draft'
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
        <label className="text-label font-semibold uppercase text-ink-muted" htmlFor={textId}>
          Question text
        </label>
        <textarea
          id={textId}
          rows={2}
          maxLength={QUESTION_TEXT_MAX_LENGTH}
          value={q.text}
          onChange={(event) => onChange({ ...q, text: event.target.value })}
          aria-invalid={textError === undefined ? undefined : true}
          aria-describedby={textError === undefined ? undefined : `${textId}-error`}
          className={cn(
            'min-h-12 w-full resize-y scroll-my-6 rounded-tile border-2 bg-surface px-4 py-3 text-body text-ink',
            textError === undefined ? 'border-line' : 'border-danger',
          )}
        />
        {textError === undefined ? null : (
          <p
            id={`${textId}-error`}
            role="alert"
            className="text-small font-semibold text-danger-ink"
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
                id={id}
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
                <Button
                  variant="ghost"
                  aria-label={`Remove choice ${letter}`}
                  onClick={() => {
                    onChange(removeChoice(q, i))
                    focusField(`${base}.choices.${Math.min(i, q.choices.length - 2)}`)
                  }}
                >
                  <span aria-hidden="true">×</span>
                </Button>
              )}
            </div>
          )
        })}
        {q.choices.length === MAX_CHOICES_PER_QUESTION ? null : (
          <div>
            <Button
              variant="secondary"
              onClick={() => {
                onChange({ ...q, choices: [...q.choices, { key: crypto.randomUUID(), text: '' }] })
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
          <legend className="mb-1.5 text-label font-semibold uppercase text-ink-muted">
            Correct answer
          </legend>
          <div className="flex flex-wrap gap-2">
            {q.choices.map((c, i) => {
              const letter = String.fromCharCode(65 + i)
              return (
                <label
                  key={c.key}
                  className={cn(
                    'flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-tile border px-3 font-semibold',
                    i === q.correctChoiceIndex
                      ? 'border-success bg-success-soft text-success-ink'
                      : 'border-line',
                  )}
                >
                  <input
                    type="radio"
                    id={i === 0 ? answerId : undefined}
                    name={answerId}
                    className="accent-success"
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
              role="alert"
              className="mt-1.5 text-small font-semibold text-danger-ink"
            >
              {answerError}
            </p>
          )}
        </fieldset>
        <TextField
          id={`${base}.timeLimitSeconds`}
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
