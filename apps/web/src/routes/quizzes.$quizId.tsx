import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/quizzes/$quizId')({
  component: QuizEditorPage,
})

function QuizEditorPage() {
  return <h1>Edit quiz</h1>
}
