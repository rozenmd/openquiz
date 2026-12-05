import { createFileRoute } from '@tanstack/react-router'
import { QuizLibrary } from '../features/quizzes/library'
import { QuizLoading, QuizLoadError } from '../features/quizzes/screens'
import { listQuizzes } from '../server/openquiz'

export const Route = createFileRoute('/quizzes/')({
  head: () => ({ meta: [{ title: 'Your quizzes · openquiz' }] }),
  loader: { handler: () => listQuizzes(), staleReloadMode: 'blocking' },
  preloadStaleTime: 0,
  pendingMs: 200,
  pendingComponent: () => <QuizLoading title="Your quizzes" />,
  errorComponent: () => <QuizLoadError title="Your quizzes" message="Could not load quizzes." />,
  component: QuizzesPage,
})

function QuizzesPage() {
  const result = Route.useLoaderData()
  if (!result.ok) {
    return (
      <QuizLoadError title="Your quizzes" message={`Could not load quizzes: ${result.message}`} />
    )
  }
  return <QuizLibrary quizzes={result.value.quizzes} />
}
