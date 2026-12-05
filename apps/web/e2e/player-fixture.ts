/**
 * Vite dev entry only: /e2e/player?scene=question. No production route,
 * query flag or test controls in the product. The default scene is nickname;
 * view keys are in player-scenes.ts. Other entries: restore (saved seat),
 * reconnect (offline question), nicknameTaken, roomFull, unknownSeat, answerClosed.
 * lateQuestion, lateReveal and lateLeaderboard accept a fresh nickname immediately;
 * gameEnded blocks fresh joins before a connection is created.
 * Open screenshot scenes in a fresh tab/session to avoid restoring an earlier seat.
 * The fake models server frames and records commands, not sockets, reconnection
 * backoff or the game engine. The real landing route is tested separately.
 */
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { ClientMessage, ErrorCode, GameStatus } from '@openquiz/shared'
import { PlayerRoom } from '../src/features/play/player-room'
import type { RoomConnectionOptions } from '../src/lib/room-connection'
import { createFakeRoomConnection } from '../src/lib/room-connection-fake'
import type { FakeRoomConnection } from '../src/lib/room-connection-fake'
import '../src/styles/app.css'
import { lateJoinViews, playerGame, playerViews } from './player-scenes'
import type { PlayerViewScene } from './player-scenes'

const errors = {
  nicknameTaken: { code: 'nickname_taken', message: 'That nickname is already taken.' },
  unknownSeat: { code: 'player_unknown', message: 'That seat no longer exists.' },
  answerClosed: { code: 'question_closed', message: 'The answer window has closed.' },
  roomFull: { code: 'room_full', message: 'This game is full.' },
} satisfies Record<string, { code: ErrorCode; message: string }>
type Scene =
  | 'gameEnded'
  | keyof typeof lateJoinViews
  | PlayerViewScene
  | keyof typeof errors
  | 'reconnect'
  | 'restore'
  | 'nickname'

function isViewScene(key: string): key is PlayerViewScene {
  return Object.hasOwn(playerViews, key)
}
function isLateJoinScene(key: string): key is keyof typeof lateJoinViews {
  return Object.hasOwn(lateJoinViews, key)
}
function isErrorScene(key: string): key is keyof typeof errors {
  return Object.hasOwn(errors, key)
}
function parseScene(value: string | null): Scene {
  if (!value) {
    return 'nickname'
  }
  if (
    value === 'nickname' ||
    value === 'reconnect' ||
    value === 'restore' ||
    value === 'gameEnded'
  ) {
    return value
  }
  if (isViewScene(value) || isErrorScene(value) || isLateJoinScene(value)) {
    return value
  }
  throw new Error(`Unknown player fixture scene: ${value}`)
}

const scene = parseScene(new URLSearchParams(location.search).get('scene'))
const savedKey = `openquiz:player:${playerGame.joinCode}`
if (scene === 'unknownSeat' || scene === 'restore') {
  // Use a token distinct from a fresh fake's. A successful restore must pass it to the factory.
  sessionStorage.setItem(savedKey, 'b'.repeat(64))
}
const connections: Array<FakeRoomConnection> = []
function current() {
  const connection = connections.at(-1)
  if (!connection) {
    throw new Error('PlayerRoom has not created a connection yet')
  }
  return connection
}
function createConnection(options: RoomConnectionOptions) {
  const token = options.playerToken ?? playerViews.lobby.playerToken
  const initial = isViewScene(scene)
    ? playerViews[scene]
    : scene === 'answerClosed' || scene === 'reconnect'
      ? playerViews.question
      : null
  const fake = createFakeRoomConnection({
    ...options,
    playerToken: token,
    initialView: initial ? { ...initial, playerToken: token } : undefined,
  })
  if (isLateJoinScene(scene)) {
    const view = lateJoinViews[scene]
    const join = fake.join.bind(fake)
    fake.join = (nickname) => {
      join(nickname)
      fake.serverView({ ...view, nickname, playerToken: token })
    }
  }
  connections.push(fake)
  // Errors are events, not snapshots. Deliver only once, after the real hook subscribes.
  if (connections.length === 1 && (isErrorScene(scene) || scene === 'reconnect')) {
    const unsubscribe = fake.subscribe((event) => {
      if (event.type === 'status' && event.status === 'open') {
        unsubscribe()
        setTimeout(() => {
          if (scene === 'reconnect') {
            fake.disconnect()
          } else {
            const { code, message } = errors[scene]
            if (code === 'room_full' || code === 'player_unknown') {
              fake.terminate(code, message)
            } else {
              fake.fail(code, message)
            }
          }
        }, 0)
      }
    })
  }
  return fake
}

const controls = {
  view(key: PlayerViewScene) {
    const fake = current()
    fake.serverView({ ...playerViews[key], playerToken: fake.playerToken })
  },
  fail(code: ErrorCode, message: string) {
    current().fail(code, message)
  },
  terminate(code: ErrorCode, message: string) {
    current().terminate(code, message)
  },
  refuseNextSend() {
    const fake = current()
    const send = fake.send.bind(fake)
    fake.send = () => {
      fake.send = send
      return false
    }
  },
  sent(): Array<ClientMessage> {
    return connections.flatMap((connection) => connection.sent)
  },
  drop() {
    current().disconnect()
  },
  reconnect() {
    current().connect()
  },
  connectionCount() {
    return connections.length
  },
  token() {
    return current().playerToken
  },
}
declare global {
  interface Window {
    playerFixture: typeof controls
  }
}
window.playerFixture = controls
const root = document.getElementById('root')
if (!root) {
  throw new Error('Missing fixture root')
}
const game: GameStatus =
  scene === 'gameEnded'
    ? { ...playerGame, phase: 'final', canJoin: false, joinBlockedReason: 'game_finished' }
    : isLateJoinScene(scene)
      ? { ...playerGame, phase: lateJoinViews[scene].phase }
      : playerGame
createRoot(root).render(createElement(PlayerRoom, { game, createConnection }))
