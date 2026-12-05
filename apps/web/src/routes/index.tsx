import { createFileRoute } from '@tanstack/react-router'
import { codeFromSearch } from '../features/play/join'
import { JoinScreen } from '../features/play/join-screen'
import { getGame } from '../server/openquiz'

interface JoinSearch {
  code?: string | number
}

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Join a game · openquiz' }] }),
  validateSearch: ({ code }): JoinSearch =>
    (typeof code === 'number' || typeof code === 'string') && codeFromSearch(code) !== undefined
      ? { code }
      : {},
  component: JoinPage,
})

function JoinPage() {
  const { code } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <JoinScreen
      key={code}
      initialCode={codeFromSearch(code)}
      lookup={(data) => getGame({ data })}
      enterGame={(joinCode) => navigate({ to: '/play/$code', params: { code: joinCode } })}
    />
  )
}
