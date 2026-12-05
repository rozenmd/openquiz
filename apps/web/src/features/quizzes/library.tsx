import {
  MAX_QUESTIONS_PER_QUIZ,
  MAX_QUIZZES_PER_HOST,
  MIN_QUESTIONS_PER_QUIZ,
} from '@openquiz/shared'
import type { QuizSummary } from '@openquiz/shared'
import { Link, useHydrated, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Button, ConfirmDialog, EmptyState, ScreenHeader, StatusMessage } from '../../components/ui'
import { createGame, createQuiz, deleteQuiz } from '../../server/openquiz'
import { starterQuiz } from './draft'
import { QuizScreen } from './screens'

const dateFormat = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})
type Pending = { type: 'create' } | { type: 'start' | 'delete'; id: string }

export function QuizLibrary({ quizzes }: { quizzes: ReadonlyArray<QuizSummary> }) {
  const hydrated = useHydrated()
  const navigate = useNavigate()
  const router = useRouter()
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<QuizSummary | null>(null)

  async function run(action: Pending) {
    if (pending !== null) {
      return
    }
    setPending(action)
    setError('')
    try {
      switch (action.type) {
        case 'create': {
          const result = await createQuiz({ data: starterQuiz })
          if (!result.ok) {
            setError(`Could not create quiz: ${result.message}`)
            break
          }
          await navigate({ to: '/quizzes/$quizId', params: { quizId: result.value.quiz.id } })
          break
        }
        case 'start': {
          const result = await createGame({ data: action.id })
          if (!result.ok) {
            setError(
              result.code === 'join_code_taken'
                ? 'No join code was available. Try starting the game again.'
                : `Could not start game: ${result.message}`,
            )
            break
          }
          await navigate({ to: '/host/$code', params: { code: result.value.game.joinCode } })
          break
        }
        case 'delete': {
          const result = await deleteQuiz({ data: action.id })
          if (!result.ok) {
            setError(`Could not delete quiz: ${result.message}`)
            break
          }
          await router.invalidate({ filter: (match) => match.routeId === '/quizzes/' })
          const nextQuiz = quizzes.find((quiz) => quiz.id !== action.id)
          requestAnimationFrame(() =>
            document.getElementById(nextQuiz ? `edit-${nextQuiz.id}` : 'new-quiz')?.focus(),
          )
          break
        }
      }
    } catch {
      setError('Could not reach the server. Try again.')
    } finally {
      setPending(null)
    }
  }

  const atCapacity = quizzes.length >= MAX_QUIZZES_PER_HOST
  const createButton = (
    <Button
      compact
      pending={pending?.type === 'create'}
      id="new-quiz"
      size="lg"
      disabled={!hydrated || pending !== null || atCapacity}
      aria-describedby={atCapacity ? 'quiz-limit' : undefined}
      onClick={() => void run({ type: 'create' })}
    >
      {pending?.type === 'create' ? 'Creating…' : 'New quiz'}
    </Button>
  )
  return (
    <QuizScreen>
      <ScreenHeader
        title="Your quizzes"
        actions={quizzes.length === 0 ? undefined : createButton}
      />
      {atCapacity ? (
        <p id="quiz-limit" className="max-w-[56ch] text-pretty">
          Delete a quiz to create another. Your library holds up to {MAX_QUIZZES_PER_HOST} quizzes.
        </p>
      ) : null}
      {error ? (
        <StatusMessage tone="error" announcement="polite">
          {error}
        </StatusMessage>
      ) : null}
      {quizzes.length === 0 ? (
        <EmptyState label="No quizzes yet" action={createButton} />
      ) : (
        <ul role="list" className="divide-y divide-line" aria-label="Quizzes">
          {quizzes.map((quiz) => (
            <li key={quiz.id}>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4 sm:py-3">
                <div className="min-w-0">
                  <h2 className="max-w-[56ch] text-heading font-semibold text-balance wrap-anywhere">
                    <Link
                      disabled={pending !== null}
                      className="inline-flex min-h-12 items-center underline decoration-ink/40 underline-offset-4 hover:decoration-ink md:pointer-fine:not-any-pointer-coarse:min-h-9"
                      to="/quizzes/$quizId"
                      id={`edit-${quiz.id}`}
                      params={{ quizId: quiz.id }}
                    >
                      {quiz.title}
                    </Link>
                  </h2>
                  <p className="flex max-w-[56ch] flex-wrap gap-x-2 text-body text-pretty text-ink-muted tabular-nums sm:text-small">
                    <span>
                      {quiz.questionCount} {quiz.questionCount === 1 ? 'question' : 'questions'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Updated{' '}
                      <time dateTime={new Date(quiz.updatedAt).toISOString()}>
                        {dateFormat.format(quiz.updatedAt)} UTC
                      </time>
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button
                    compact
                    pending={pending?.type === 'start' && pending.id === quiz.id}
                    variant="secondary"
                    disabled={
                      !hydrated ||
                      pending !== null ||
                      quiz.questionCount < MIN_QUESTIONS_PER_QUIZ ||
                      quiz.questionCount > MAX_QUESTIONS_PER_QUIZ
                    }
                    onClick={() => void run({ type: 'start', id: quiz.id })}
                  >
                    {pending?.type === 'start' && pending.id === quiz.id
                      ? 'Starting…'
                      : 'Start game'}
                  </Button>
                  <Button
                    compact
                    pending={pending?.type === 'delete' && pending.id === quiz.id}
                    variant="ghost"
                    disabled={!hydrated || pending !== null}
                    onClick={() => setDeleting(quiz)}
                  >
                    {pending?.type === 'delete' && pending.id === quiz.id ? 'Deleting…' : 'Delete'}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {deleting === null ? null : (
        <ConfirmDialog
          open
          title={`Delete “${deleting.title}”?`}
          description="This will delete the quiz and all its questions."
          confirmLabel="Delete quiz"
          onOpenChange={(open) => {
            if (!open) {
              setDeleting(null)
            }
          }}
          onConfirm={() => {
            setDeleting(null)
            void run({ type: 'delete', id: deleting.id })
          }}
        />
      )}
    </QuizScreen>
  )
}
