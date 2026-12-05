import type { Quiz, ServerMessage } from '@openquiz/shared'
import { hashHostKey, parseServerMessage } from '@openquiz/shared'
import { env } from 'cloudflare:workers'
import { exports } from 'cloudflare:workers'

/** The Worker entry, typed for the tests (GlobalProps is not declared here). */
interface AppWorker {
  fetch(request: string | URL | Request, init?: RequestInit): Promise<Response>
}

const appWorker = (exports as unknown as { default: AppWorker }).default

/** A syntactically valid host key; tests do not need real entropy. */
export const TEST_HOST_KEY = 'a'.repeat(64)

export const ORIGIN = 'https://openquiz.test'

/** Calls the Worker's default export, so tests exercise the real Hono app. */
export function fetchApp(path: string, init?: RequestInit): Promise<Response> {
  return appWorker.fetch(`${ORIGIN}${path}`, init)
}

export function makeQuiz(overrides: Partial<Quiz> = {}): Quiz {
  return {
    id: 'quiz-1',
    title: 'Solar system',
    questions: [
      {
        id: 'question-1',
        text: 'Which planet is closest to the sun?',
        choices: [
          { index: 0, text: 'Mercury' },
          { index: 1, text: 'Venus' },
          { index: 2, text: 'Earth' },
        ],
        correctChoiceIndex: 0,
        timeLimitSeconds: 20,
      },
    ],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

/** Initialises a room directly through the Durable Object RPC surface. */
export async function initRoom(joinCode: string, quiz: Quiz = makeQuiz()) {
  const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(joinCode))
  return stub.initRoom({
    joinCode,
    hostKeyHash: await hashHostKey(TEST_HOST_KEY),
    quiz,
  })
}

export interface ConnectOptions {
  readonly role?: 'host' | 'player'
  readonly hostKey?: string
}

/** Opens a WebSocket through the Worker's default export. */
export async function connect(
  joinCode: string,
  { role = 'player', hostKey }: ConnectOptions = {},
): Promise<WebSocket> {
  const url = `${ORIGIN}/rooms/${joinCode}/ws?role=${role}`
  const headers: Record<string, string> = { Upgrade: 'websocket' }
  if (hostKey !== undefined) headers.Authorization = `Bearer ${hostKey}`

  const response = await appWorker.fetch(url, { headers })
  if (response.status !== 101) {
    throw new Error(`expected a 101 upgrade, got ${response.status}: ${await response.text()}`)
  }
  const socket = response.webSocket
  if (socket === null) throw new Error('101 response has no webSocket')
  socket.accept()
  return socket
}

/** Waits for the next frame and decodes it with the shared server schema. */
export function nextMessage(socket: WebSocket): Promise<ServerMessage> {
  return new Promise((resolve, reject) => {
    socket.addEventListener(
      'message',
      (event) => {
        const parsed = parseServerMessage(String(event.data))
        if (!parsed.ok) {
          reject(new Error(`frame did not match ServerMessageSchema: ${parsed.message}`))
          return
        }
        resolve(parsed.value)
      },
      { once: true },
    )
    socket.addEventListener('error', () => reject(new Error('socket error')), { once: true })
  })
}
