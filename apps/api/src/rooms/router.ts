import { Hono } from 'hono'
import type { ApiEnv } from '../env'
import type { AppRuntime } from '../runtime'

/**
 * Room routes. The WebSocket upgrade is proxied straight to the `GameRoom`
 * Durable Object for the join code; the room itself speaks the realtime
 * protocol from `@openquiz/shared`.
 */
export function createRoomsRouter(_runtime: AppRuntime) {
  const rooms = new Hono<{ Bindings: ApiEnv }>()

  rooms.get('/:code/ws', async (c) => {
    const code = c.req.param('code')
    const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(code))
    return stub.fetch(c.req.raw)
  })

  return rooms
}
