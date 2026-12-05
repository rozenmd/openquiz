import {
  MAX_QUESTIONS_PER_QUIZ,
  MIN_QUESTIONS_PER_QUIZ,
  QUIZ_TITLE_MAX_LENGTH,
} from '@openquiz/shared'
import type { Quiz } from '@openquiz/shared'
import { useBlocker, useHydrated } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { Button, ConfirmDialog, ScreenHeader, StatusMessage, TextField } from '../../components/ui'
import type { StatusTone } from '../../components/ui'
import { blankQuestion, fromQuiz, moveQuestion, starterQuiz, validateDraft } from './draft'
import type { FieldErrors } from './draft'
import { reloadDraft, saveDraft } from './actions'
import { Conflict } from './conflict'
import type { Resolution } from './conflict'
import { QuestionFields, focusField } from './question-fields'
import { LibraryLink, QuizScreen, RemoveField } from './screens'

const noErrors: FieldErrors = new Map()

type Operation = 'save' | Resolution | null
type SaveStatus = { label: string; tone: StatusTone }

function editorStatus(operation: Operation, conflict: boolean, dirty: boolean): SaveStatus {
  if (operation !== null) {
    return { label: operation === 'reload' ? 'Reloading…' : 'Saving…', tone: 'loading' }
  }
  if (conflict) {
    return { label: 'Out of date', tone: 'neutral' }
  }
  return dirty ? { label: 'Unsaved changes', tone: 'neutral' } : { label: 'Saved', tone: 'success' }
}

export function QuizEditor({ quiz }: { quiz: Quiz }) {
  const hydrated = useHydrated()
  const [saved, setSaved] = useState(() => fromQuiz(quiz))
  const [draft, setDraft] = useState(saved)
  const [expanded, setExpanded] = useState<string | undefined>(draft.questions[0]?.key)
  const [attempted, setAttempted] = useState(false)
  const [revision, setRevision] = useState(quiz.updatedAt)
  const [conflict, setConflict] = useState(false)
  const [operation, setOperation] = useState<Operation>(null)
  const busy = operation !== null
  const [failure, setFailure] = useState('')
  const pending = useRef<ReturnType<typeof saveDraft> | null>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const validation = attempted ? validateDraft(draft) : undefined
  const errors = validation?.ok === false ? validation.errors : noErrors
  const blocker = useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (current.pathname === next.pathname) {
        return false
      }
      // A sent PUT cannot be discarded. Hold this navigation until its result is
      // known: leave after success, or ask about the still-local draft on failure.
      const inFlight = pending.current
      if (inFlight !== null && (await inFlight).kind === 'synced') {
        return false
      }
      return dirty
    },
    disabled: !dirty && !busy,
    enableBeforeUnload: dirty || busy,
    withResolver: true,
  })

  async function sync(action: 'save' | Resolution) {
    if (pending.current !== null || (action === 'save' ? !dirty || conflict : !conflict)) {
      return
    }
    setOperation(action)
    setFailure('')
    const request =
      action === 'reload'
        ? reloadDraft(quiz.id)
        : saveDraft(quiz.id, draft, action === 'overwrite' ? 'overwrite' : revision)
    pending.current = request
    const result = await request
    pending.current = null
    setOperation(null)
    switch (result.kind) {
      case 'conflict':
        setConflict(true)
        focusField('reload-latest')
        break
      case 'failed':
        setFailure(result.message)
        break
      case 'invalid': {
        setAttempted(true)
        const first = result.errors.keys().next().value
        if (first !== undefined) {
          if (first.startsWith('questions.')) {
            setExpanded(draft.questions[Number(first.split('.')[1])]?.key)
          }
          focusField(first)
        }
        break
      }
      case 'synced': {
        setRevision(result.quiz.updatedAt)
        setConflict(false)
        const next = fromQuiz(result.quiz)
        // The API can assign new question IDs on PUT. Keep the same question open.
        const openIndex = draft.questions.findIndex((q) => q.key === expanded)
        setExpanded(next.questions[openIndex]?.key)
        setSaved(next)
        setDraft(next)
        setAttempted(false)
        if (action !== 'save') {
          focusField('title')
        }
        break
      }
    }
  }

  const status = editorStatus(operation, conflict, dirty)
  return (
    <QuizScreen>
      <LibraryLink />
      <ScreenHeader
        title="Edit quiz"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <StatusMessage tone={status.tone} announcement="polite">
              {status.label}
            </StatusMessage>
            <Button
              compact
              pending={operation === 'save'}
              size="lg"
              type="submit"
              form="quiz-editor"
              disabled={busy || !dirty || conflict}
            >
              Save changes
            </Button>
          </div>
        }
      />
      {conflict ? <Conflict busy={busy} onResolve={sync} /> : null}
      {failure && (dirty || conflict) ? (
        <StatusMessage tone="error" announcement="polite">
          {failure}
        </StatusMessage>
      ) : null}
      <form
        id="quiz-editor"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void sync('save')
        }}
      >
        <fieldset disabled={!hydrated || busy} className="grid min-w-0 gap-6">
          <TextField
            compact
            id="title"
            name="title"
            type="text"
            autoComplete="off"
            onFocus={(event) => {
              if (draft.title === starterQuiz.title) {
                event.target.select()
              }
            }}
            label="Quiz title"
            value={draft.title}
            maxLength={QUIZ_TITLE_MAX_LENGTH}
            error={errors.get('title')}
            inputClassName="scroll-my-6"
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-heading font-semibold">
              Questions{' '}
              <span className="font-medium tabular-nums text-ink-muted">
                ({draft.questions.length})
              </span>
            </h2>
            <Button
              compact
              aria-controls="quiz-questions"
              variant="secondary"
              disabled={draft.questions.length >= MAX_QUESTIONS_PER_QUIZ}
              onClick={() => {
                const question = blankQuestion()
                setDraft({ ...draft, questions: [...draft.questions, question] })
                setExpanded(question.key)
                focusField(`questions.${draft.questions.length}.text`)
              }}
            >
              Add question
            </Button>
          </div>
          <ol id="quiz-questions" role="list" className="divide-y divide-line">
            {draft.questions.map((q, index) => {
              const open = expanded === q.key
              const headingId = `question-${q.key}`
              const fieldsId = `${headingId}-fields`
              const needsAttention = [...errors.keys()].some((field) =>
                field.startsWith(`questions.${index}.`),
              )
              return (
                <li key={q.key} className="py-2">
                  <h3>
                    <button
                      type="button"
                      id={headingId}
                      aria-expanded={open}
                      aria-controls={fieldsId}
                      onClick={() => setExpanded(open ? undefined : q.key)}
                      className="flex min-h-12 w-full md:pointer-fine:not-any-pointer-coarse:min-h-9 items-center justify-between gap-4 text-left"
                    >
                      <span className="grid min-w-0 gap-1">
                        <span className="text-heading font-semibold">Question {index + 1}</span>
                        {open || !q.text ? null : (
                          <span className="max-w-[56ch] text-pretty wrap-anywhere text-ink-muted">
                            {q.text}
                          </span>
                        )}
                        {!open && needsAttention ? (
                          <span className="font-medium text-danger-ink">Needs attention</span>
                        ) : null}
                      </span>
                      <span aria-hidden="true" className="text-heading font-semibold">
                        {open ? '−' : '+'}
                      </span>
                    </button>
                  </h3>
                  <div id={fieldsId} hidden={!open}>
                    {open ? (
                      <div className="mt-4 grid gap-5">
                        <QuestionFields
                          question={q}
                          index={index}
                          errors={errors}
                          onChange={(question) =>
                            setDraft({
                              ...draft,
                              questions: draft.questions.map((old) =>
                                old.key === question.key ? question : old,
                              ),
                            })
                          }
                        />
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          <Button
                            compact
                            variant="ghost"
                            disabled={index === 0}
                            onClick={() => {
                              setDraft(moveQuestion(draft, index, -1))
                              focusField(headingId)
                            }}
                          >
                            Move up
                          </Button>
                          <Button
                            compact
                            variant="ghost"
                            disabled={index === draft.questions.length - 1}
                            onClick={() => {
                              setDraft(moveQuestion(draft, index, 1))
                              focusField(headingId)
                            }}
                          >
                            Move down
                          </Button>
                          <RemoveField
                            label="Remove question"
                            confirmLabel="Remove question"
                            description="This question and its choices will be removed from the quiz."
                            title={
                              q.text
                                ? `Remove question ${index + 1}, “${q.text}”?`
                                : `Remove question ${index + 1}?`
                            }
                            disabled={draft.questions.length <= MIN_QUESTIONS_PER_QUIZ}
                            onRemove={() => {
                              const questions = draft.questions.filter((item) => item.key !== q.key)
                              const next = questions[Math.min(index, questions.length - 1)]
                              setDraft({ ...draft, questions })
                              setExpanded(next?.key)
                              if (next !== undefined) {
                                focusField(`question-${next.key}`)
                              }
                            }}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        </fieldset>
      </form>
      {blocker.status === 'blocked' ? (
        <ConfirmDialog
          open
          title="Discard unsaved changes?"
          description="Edits since the last save will be lost."
          cancelLabel="Keep editing"
          confirmLabel="Discard changes"
          onOpenChange={(open) => {
            if (!open) {
              blocker.reset()
            }
          }}
          onConfirm={blocker.proceed}
        />
      ) : null}
    </QuizScreen>
  )
}
