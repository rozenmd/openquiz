import { createFileRoute } from '@tanstack/react-router'
import { loadEditor } from '../features/quizzes/actions'
import { QuizEditor } from '../features/quizzes/editor'
import { LibraryLink, QuizLoadError, QuizLoading, QuizScreen } from '../features/quizzes/screens'

export const Route = createFileRoute('/quizzes/$quizId')({
  head: () => ({ meta: [{ title: 'Edit quiz · OpenQuiz' }] }),
  loader: { handler: ({ params }) => loadEditor(params.quizId), staleReloadMode: 'blocking' },
  preloadStaleTime: 0,
  pendingMs: 200,
  pendingComponent: () => <QuizLoading title="Edit quiz" />,
  notFoundComponent: () => (
    <QuizScreen>
      <h1 className="text-title font-semibold">Quiz not found</h1>
      <LibraryLink />
    </QuizScreen>
  ),
  errorComponent: () => <QuizLoadError title="Edit quiz" message="Could not load quiz." back />,
  component: QuizEditorPage,
})

function QuizEditorPage() {
  const result = Route.useLoaderData()
  if (!result.ok) {
    return (
      <QuizLoadError title="Edit quiz" message={`Could not load quiz: ${result.message}`} back />
    )
  }
  return <QuizEditor key={result.value.quiz.id} quiz={result.value.quiz} />
}
