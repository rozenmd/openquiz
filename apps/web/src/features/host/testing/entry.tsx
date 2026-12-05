import { createRoot } from 'react-dom/client'
import type { ErrorCode, HostView } from '@openquiz/shared'
import { HostRoom } from '../host-room'
import { hostView, joinCode } from './views'
import { createFakeRoomConnection } from '../../../lib/room-connection-fake'
import '../../../styles/app.css'

// A Vite-dev HTML entry for browser/component tests. Neither it nor this fake
// is imported by the router, the production client or the Worker entry.
const params = new URLSearchParams(location.search)
const fake = createFakeRoomConnection({ role: 'host', joinCode })
function terminate(code: ErrorCode, message: string) {
  fake.fail(code, message)
  fake.disconnect()
}
function show(phase: HostView['phase'], number = 1) {
  fake.serverView(hostView(phase, number))
}
function initialFrame() {
  switch (params.get('state')) {
    case 'connecting':
      return
    case 'empty':
      fake.serverView({ ...hostView('lobby'), players: [] })
      return
    case 'missing':
      terminate('game_not_found', 'No game with that join code.')
      return
    case 'forbidden':
      terminate('forbidden', 'Open this room in the browser that started the game.')
      return
    case 'ended':
      terminate('game_finished', 'This room is no longer available.')
      return
    case 'question':
      show('question')
      return
    case 'reveal':
      show('reveal')
      return
    case 'leaderboard':
      show('leaderboard')
      return
    case 'last':
      show('leaderboard', 2)
      return
    case 'final':
      show('final')
      return
    case 'reconnecting':
      show('question')
      fake.disconnect()
      return
    case 'error':
      show('lobby')
      fake.fail('wrong_phase', 'The game has already started.')
      return
    default:
      show('lobby')
  }
}

// Script views explicitly in the browser test, exactly as the room would:
// command delivery, progress broadcasts and server acknowledgement are independent.
const driver = { fake, show, terminate }
declare global {
  interface Window {
    hostFixture: typeof driver
  }
}
window.hostFixture = driver
const unsubscribe = fake.subscribe((event) => {
  if (event.type === 'status' && event.status === 'open') {
    unsubscribe()
    queueMicrotask(initialFrame)
  }
})
const root = document.getElementById('root')
if (root === null) {
  throw new Error('Host fixture root is missing')
}
createRoot(root).render(
  <HostRoom
    joinCode={joinCode}
    connection={fake}
    {...(params.has('example') && { origin: 'https://openquiz.example' })}
  />,
)
