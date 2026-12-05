import { JOIN_CODE_REGEX } from '@openquiz/shared'
import { createFileRoute } from '@tanstack/react-router'
import { HostRoom, Unavailable } from '../features/host/host-room'

export const Route = createFileRoute('/host/$code')({
  head: () => ({ meta: [{ title: 'Host game · openquiz' }] }),
  component: HostGamePage,
})

function HostGamePage() {
  const { code } = Route.useParams()
  if (!JOIN_CODE_REGEX.test(code)) {
    return <Unavailable code="game_not_found" message="Join codes are six digits." />
  }
  return <HostRoom key={code} joinCode={code} />
}
