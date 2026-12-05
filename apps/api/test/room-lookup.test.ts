import { GameResponseSchema, MAX_PLAYERS_PER_ROOM, encodeClientMessage } from '@openquiz/shared'
import type { ClientMessage } from '@openquiz/shared'
import { runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { Schema } from 'effect'
import { expect, it } from 'vite-plus/test'
import { TEST_HOST_KEY, connect, fetchApp, initRoom, nextMessage } from './helpers'

async function lookup(code: string) {
  const response = await fetchApp(`/games/${code}`)
  expect(response.status).toBe(200)
  return Schema.decodeUnknownSync(GameResponseSchema)(await response.json()).game
}

async function request(socket: WebSocket, message: ClientMessage) {
  const response = nextMessage(socket)
  socket.send(encodeClientMessage(message))
  return response
}

it('GET /games/:code matches seat admission in a running, full and finished game', async () => {
  const code = '302006'
  await initRoom(code)
  const host = await connect(code, { role: 'host', hostKey: TEST_HOST_KEY })
  await request(host, { type: 'host.start' })
  expect(await lookup(code)).toMatchObject({ phase: 'question', canJoin: true })
  // Seed offline seats in the real DB instead of opening 199 fake phones.
  const stub = env.GAME_ROOM.getByName(code)
  await runInDurableObject(stub, (_r, ctx) => {
    for (let i = 1; i < MAX_PLAYERS_PER_ROOM; i++) {
      ctx.storage.sql.exec(
        'INSERT INTO players (id, token, nickname, nickname_key, joined_at) VALUES (?, ?, ?, ?, 0)',
        `p${i}`,
        `test-token-seat-${i}`,
        `Seat ${i}`,
        `seat ${i}`,
      )
    }
  })
  const ada = await connect(code)
  const join = { type: 'player.join', nickname: 'Ada', playerToken: 'a'.repeat(64) } as const
  expect(await request(ada, { ...join, nickname: ' Ada' })).toMatchObject({
    code: 'invalid_message',
  })
  const joined = nextMessage(host)
  expect(await request(ada, join)).toMatchObject({ view: { phase: 'question', nickname: 'Ada' } })
  expect(await joined).toMatchObject({ view: { playerCount: MAX_PLAYERS_PER_ROOM } })
  expect(await lookup(code)).toMatchObject({
    phase: 'question',
    canJoin: false,
    joinBlockedReason: 'room_full',
    playerCount: MAX_PLAYERS_PER_ROOM,
  })
  const refused = await connect(code)
  expect(
    await request(refused, { ...join, nickname: 'Bob', playerToken: 'b'.repeat(64) }),
  ).toMatchObject({ code: 'room_full' })
  const rejoined = nextMessage(host)
  const retry = await connect(code)
  expect(
    await request(retry, { type: 'player.rejoin', playerToken: join.playerToken }),
  ).toMatchObject({ view: { nickname: 'Ada' } })
  expect(await rejoined).toMatchObject({ view: { phase: 'question' } })
  expect(await request(host, { type: 'host.end' })).toMatchObject({ view: { phase: 'final' } })
  expect(await lookup(code)).toMatchObject({
    phase: 'final',
    canJoin: false,
    joinBlockedReason: 'game_finished',
  })
})
