import {
  MAX_QUESTIONS_PER_QUIZ,
  MIN_QUESTIONS_PER_QUIZ,
  QUIZ_TITLE_MAX_LENGTH,
} from '@openquiz/shared'
import type { Quiz } from '@openquiz/shared'
import { useBlocker } from '@tanstack/react-router'
import { useState } from 'react'
import { Button, Panel, ScreenHeader, StatusMessage, TextField } from '../../components/ui'
import { blankQuestion, fromQuiz, moveQuestion, validateDraft } from './draft'
import type { FieldErrors } from './draft'
import { saveDraft } from './actions'
import { QuestionFields, focusField } from './question-fields'
import { Confirm, LibraryLink, QuizScreen } from './screens'

const noErrors: FieldErrors = new Map()

export function QuizEditor({ quiz }: { quiz: Quiz }) {
  const [saved, setSaved] = useState(() => fromQuiz(quiz))
  const [draft, setDraft] = useState(saved)
  const [expanded, setExpanded] = useState<string | undefined>(draft.questions[0]?.key)
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const validation = attempted ? validateDraft(draft) : undefined
  const errors = validation?.ok === false ? validation.errors : noErrors
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => current.pathname !== next.pathname,
    disabled: !dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  })

  async function save() {
    if (saving || !dirty) {
      return
    }
    setSaving(true)
    setFailure('')
    const result = await saveDraft(quiz.id, draft)
    setSaving(false)
    switch (result.kind) {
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
      case 'saved': {
        const next = fromQuiz(result.quiz)
        // The API can assign new question IDs on PUT. Keep the same question open.
        const openIndex = draft.questions.findIndex((q) => q.key === expanded)
        setExpanded(next.questions[openIndex]?.key)
        setSaved(next)
        setDraft(next)
        setAttempted(false)
        break
      }
    }
  }

  const status = saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'
  return (
    <QuizScreen>
      <LibraryLink />
      <ScreenHeader
        title="Edit quiz"
        actions={
          <div className="flex items-center gap-3">
            <span role="status" className="text-small font-semibold text-ink-muted">
              {status}
            </span>
            <Button type="submit" form="quiz-editor" disabled={saving || !dirty}>
              Save changes
            </Button>
          </div>
        }
      />
      {failure ? <StatusMessage tone="error">{failure}</StatusMessage> : null}
      <form
        id="quiz-editor"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <fieldset disabled={saving} className="grid min-w-0 gap-6">
          <TextField
            id="title"
            label="Quiz title"
            value={draft.title}
            maxLength={QUIZ_TITLE_MAX_LENGTH}
            error={errors.get('title')}
            inputClassName="scroll-my-6"
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-heading font-bold">
              Questions{' '}
              <span className="text-small font-semibold tabular-nums text-ink-muted">
                ({draft.questions.length})
              </span>
            </h2>
            <Button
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
          <ol className="grid gap-3">
            {draft.questions.map((q, index) => {
              const open = expanded === q.key
              const headingId = `question-${q.key}`
              const fieldsId = `${headingId}-fields`
              const needsAttention = [...errors.keys()].some((field) =>
                field.startsWith(`questions.${index}.`),
              )
              return (
                <li key={q.key}>
                  <Panel>
                    <h3>
                      <button
                        type="button"
                        id={headingId}
                        aria-expanded={open}
                        aria-controls={fieldsId}
                        onClick={() => setExpanded(open ? undefined : q.key)}
                        className="flex min-h-11 w-full items-center justify-between gap-4 text-left"
                      >
                        <span className="grid min-w-0 gap-1">
                          <span className="text-heading font-bold">Question {index + 1}</span>
                          {open || !q.text ? null : (
                            <span className="line-clamp-2 text-small wrap-anywhere text-ink-muted">
                              {q.text}
                            </span>
                          )}
                          {!open && needsAttention ? (
                            <span className="text-small font-semibold text-danger-ink">
                              Needs attention
                            </span>
                          ) : null}
                        </span>
                        <span aria-hidden="true" className="text-heading font-bold">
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
                          <div className="flex flex-wrap items-center gap-1 border-t border-line pt-3">
                            <Button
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
                              variant="ghost"
                              disabled={index === draft.questions.length - 1}
                              onClick={() => {
                                setDraft(moveQuestion(draft, index, 1))
                                focusField(headingId)
                              }}
                            >
                              Move down
                            </Button>
                            <Button
                              variant="ghost"
                              disabled={draft.questions.length <= MIN_QUESTIONS_PER_QUIZ}
                              onClick={() => {
                                const questions = draft.questions.filter(
                                  (item) => item.key !== q.key,
                                )
                                const next = questions[Math.min(index, questions.length - 1)]
                                setDraft({ ...draft, questions })
                                setExpanded(next?.key)
                                if (next !== undefined) {
                                  focusField(`question-${next.key}`)
                                }
                              }}
                            >
                              Remove question
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </Panel>
                </li>
              )
            })}
          </ol>
        </fieldset>
      </form>
      {blocker.status === 'blocked' ? (
        <Confirm
          title="Discard unsaved changes?"
          cancelLabel="Keep editing"
          confirmLabel="Discard changes"
          onCancel={blocker.reset}
          onConfirm={blocker.proceed}
        />
      ) : null}
    </QuizScreen>
  )
}
