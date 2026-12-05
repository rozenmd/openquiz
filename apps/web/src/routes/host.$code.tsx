import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/host/$code')({
  component: HostGamePage,
})

function HostGamePage() {
  return <h1>Host game</h1>
}
