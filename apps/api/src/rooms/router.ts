import {
  CreateGameRequestSchema,
  JOIN_CODE_REGEX,
  type GameResponse,
} from '@openquiz/shared'
import { Result, Schema } from 'effect'
import { Hono } from 'hono'
import type { ApiEnv } from '../env'
import { apiError, readHostKey } from '../http'
import { runRoute, type AppRuntime } from '../runtime'
import { GameRoomsService } from './room-service'

/**
 * Room WebSocket endpoint. The browser connects to
 * `wss://<web origin>/rooms/:code/ws`; the web Worker proxies the upgrade to
 * the API, which forwards it to the room Durable Object. Host connections add
 * `?role=host` and must carry the bearer host key, which the room checks
 * against the hash it stored at creation.
 */
export function createRoomsRouter() {
  const rooms = new Hono<{ Bindings: ApiEnv }>()

  rooms.get('/:code/ws', async (c) => {
    const code = c.req.param('code')
    if (!JOIN_CODE_REGEX.test(code)) {
      return apiError(c, 'invalid_request', 'join codes are six digits')
    }

    const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(code))
    return stub.fetch(c.req.raw)
  })

  return rooms
}

/**
 * Game creation and lookup. Worker C owns game creation; the route already
 * calls through the Effect service so it starts working as soon as the quiz
 * Durable Object can return a quiz.
 */
export function createGamesRouter(runtime: AppRuntime) {
  const games = new Hono<{ Bindings: ApiEnv }>()

  games.post('/', async (c) => {
    const hostKey = readHostKey(c)
    if (hostKey === undefined) return apiError(c, 'unauthorized', 'a host key is required')

    const decoded = Schema.decodeUnknownResult(CreateGameRequestSchema)(await readJson(c.req.raw))
    if (Result.isFailure(decoded)) return apiError(c, 'invalid_request', decoded.failure.message)

    const outcome = await runRoute(
      runtime,
      c.env,
      GameRoomsService.use((rooms) => rooms.createGame(hostKey, decoded.success.quizId)),
    )
    if (!outcome.ok) return apiError(c, outcome.error.code, outcome.error.message)

    return c.json({ game: outcome.value } satisfies GameResponse, 201)
  })

  games.get('/:code', async (c) => {
    const code = c.req.param('code')
    if (!JOIN_CODE_REGEX.test(code)) {
      return apiError(c, 'invalid_request', 'join codes are six digits')
    }

    const outcome = await runRoute(
      runtime,
      c.env,
      GameRoomsService.use((rooms) => rooms.getGame(code)),
    )
    if (!outcome.ok) return apiError(c, outcome.error.code, outcome.error.message)
    if (outcome.value === null) return apiError(c, 'game_not_found', `no game for code ${code}`)

    return c.json({ game: outcome.value } satisfies GameResponse)
  })

  return games
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown
  } catch {
    return undefined
  }
}
