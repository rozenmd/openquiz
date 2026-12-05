import { createFileRoute } from '@tanstack/react-router'
import { codeFromSearch } from '../features/play/join'
import { JoinScreen } from '../features/play/join-screen'
import { getGame } from '../server/openquiz'

export const Route = createFileRoute('/')({
  validateSearch: (search): { code?: string } => ({ code: codeFromSearch(search.code) }),
  component: JoinPage,
})

function JoinPage() {
  const { code } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <JoinScreen
      key={code}
      initialCode={code}
      lookup={(data) => getGame({ data })}
      enterGame={(joinCode) => navigate({ to: '/play/$code', params: { code: joinCode } })}
    />
  )
}
