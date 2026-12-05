import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: JoinPage,
})

function JoinPage() {
  return <h1>Join a game</h1>
}
