import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/play/$code')({
  component: PlayGamePage,
})

function PlayGamePage() {
  return <h1>Play game</h1>
}
