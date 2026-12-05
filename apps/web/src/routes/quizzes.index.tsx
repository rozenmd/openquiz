import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/quizzes/')({
  component: QuizzesPage,
})

function QuizzesPage() {
  return <h1>Your quizzes</h1>
}
