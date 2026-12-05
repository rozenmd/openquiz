import { GameResponseSchema, GameStatusSchema, RoomInitResultSchema } from '@openquiz/shared'
import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { env } from 'cloudflare:workers'
import { TEST_HOST_KEY, connect, fetchApp, initRoom, makeQuiz, nextMessage } from './helpers'

const TOKEN_ADA = 'a'.repeat(64)
const TOKEN_GRACE = 'b'.repeat(64)
const TOKEN_OTHER = 'c'.repeat(64)

function decodeGameStatus(body: unknown) {
  const response = Schema.decodeUnknownResult(GameResponseSchema)(body)
  if (Result.isFailure(response)) {
    throw new Error(String(response.failure))
  }
  const status = Schema.decodeUnknownResult(GameStatusSchema)(response.success.game)
  if (Result.isFailure(status)) {
    throw new Error(String(status.failure))
  }
  return status.success
}

describe('game room WebSocket', () => {
  it('lets a player join and sends a schema-valid lobby view', async () => {
    const joinCode = '100001'
    await initRoom(joinCode)

    const socket = await connect(joinCode)
    socket.send(JSON.stringify({ type: 'player.join', nickname: 'Ada', playerToken: TOKEN_ADA }))

    const message = await nextMessage(socket)
    expect(message.type).toBe('view')
    if (message.type !== 'view') {
      return
    }

    expect(message.view.role).toBe('player')
    expect(message.view.phase).toBe('lobby')
    expect(message.joinCode).toBe(joinCode)
    if (message.view.role !== 'player' || message.view.phase !== 'lobby') {
      return
    }

    expect(message.view.nickname).toBe('Ada')
    expect(message.view.quizTitle).toBe('Solar system')
    expect(message.view.questionCount).toBe(1)
    expect(message.view.playerToken.length).toBeGreaterThanOrEqual(16)
    expect(message.view.players).toEqual([{ playerId: message.view.playerId, nickname: 'Ada' }])
  })

  it('lets the host join with its host key and see the lobby', async () => {
    const joinCode = '100002'
    await initRoom(joinCode)

    const socket = await connect(joinCode, { role: 'host', hostKey: TEST_HOST_KEY })
    socket.send(JSON.stringify({ type: 'host.join' }))

    const message = await nextMessage(socket)
    expect(message.type).toBe('view')
    if (message.type !== 'view') {
      return
    }
    expect(message.view.role).toBe('host')
    expect(message.view.phase).toBe('lobby')
  })

  it('sends a typed error before closing a host connection with the wrong key', async () => {
    const joinCode = '100003'
    await initRoom(joinCode)

    const socket = await connect(joinCode, { role: 'host', hostKey: 'b'.repeat(64) })
    expect(await nextMessage(socket)).toMatchObject({ type: 'error', code: 'forbidden' })
  })

  it('broadcasts the updated roster to the host when a player joins', async () => {
    const joinCode = '100004'
    await initRoom(joinCode)

    const host = await connect(joinCode, { role: 'host', hostKey: TEST_HOST_KEY })
    host.send(JSON.stringify({ type: 'host.join' }))
    const initial = await nextMessage(host)
    expect(initial.type).toBe('view')

    const player = await connect(joinCode)
    player.send(
      JSON.stringify({ type: 'player.join', nickname: 'Grace', playerToken: TOKEN_GRACE }),
    )

    const update = await nextMessage(host)
    expect(update.type).toBe('view')
    if (update.type !== 'view' || update.view.role !== 'host' || update.view.phase !== 'lobby') {
      throw new Error('expected a host lobby view')
    }
    expect(update.view.players.map((entry) => entry.nickname)).toContain('Grace')
  })

  it('rejects a duplicate nickname, case-insensitively', async () => {
    const joinCode = '100005'
    await initRoom(joinCode)

    const first = await connect(joinCode)
    first.send(JSON.stringify({ type: 'player.join', nickname: 'Ada', playerToken: TOKEN_ADA }))
    expect((await nextMessage(first)).type).toBe('view')

    const second = await connect(joinCode)
    second.send(JSON.stringify({ type: 'player.join', nickname: 'ada', playerToken: TOKEN_OTHER }))

    const message = await nextMessage(second)
    expect(message).toMatchObject({ type: 'error', code: 'nickname_taken' })
  })

  it('rejoins with the player token and keeps the same player id', async () => {
    const joinCode = '100006'
    await initRoom(joinCode)

    const first = await connect(joinCode)
    first.send(JSON.stringify({ type: 'player.join', nickname: 'Ada', playerToken: TOKEN_ADA }))
    const joined = await nextMessage(first)
    if (joined.type !== 'view' || joined.view.role !== 'player') {
      throw new Error('expected a view')
    }

    const second = await connect(joinCode)
    second.send(JSON.stringify({ type: 'player.rejoin', playerToken: joined.view.playerToken }))
    const rejoined = await nextMessage(second)
    if (rejoined.type !== 'view' || rejoined.view.role !== 'player') {
      throw new Error('expected a view')
    }

    expect(rejoined.view.playerId).toBe(joined.view.playerId)
    expect(rejoined.view.nickname).toBe('Ada')
  })

  it('returns the same seat when a join is retried with the same token', async () => {
    const joinCode = '100012'
    await initRoom(joinCode)
    const token = 'd'.repeat(64)

    // Simulates a phone that lost its first view: the seat exists, but the
    // client never saw it. Retrying the join with its token must return the
    // same player instead of allocating a second seat or failing.
    const first = await connect(joinCode)
    first.send(JSON.stringify({ type: 'player.join', nickname: 'Ada', playerToken: token }))
    const joined = await nextMessage(first)
    if (joined.type !== 'view' || joined.view.role !== 'player') {
      throw new Error('expected a view')
    }

    const retry = await connect(joinCode)
    retry.send(JSON.stringify({ type: 'player.join', nickname: 'Ada', playerToken: token }))
    const retried = await nextMessage(retry)
    if (retried.type !== 'view' || retried.view.role !== 'player') {
      throw new Error('expected a view')
    }

    expect(retried.view.playerId).toBe(joined.view.playerId)
    expect(retried.view.playerToken).toBe(token)

    const statusResponse = await fetchApp(`/games/${joinCode}`)
    const status = decodeGameStatus(await statusResponse.json())
    expect(status.playerCount).toBe(1)
  })

  it('answers an unknown rejoin token with a typed error', async () => {
    const joinCode = '100007'
    await initRoom(joinCode)

    const socket = await connect(joinCode)
    socket.send(JSON.stringify({ type: 'player.rejoin', playerToken: 'f'.repeat(32) }))

    expect(await nextMessage(socket)).toMatchObject({ type: 'error', code: 'player_unknown' })
  })

  it('answers an invalid frame with a typed error', async () => {
    const joinCode = '100008'
    await initRoom(joinCode)

    const socket = await connect(joinCode)
    socket.send(JSON.stringify({ type: 'player.dance' }))

    expect(await nextMessage(socket)).toMatchObject({ type: 'error', code: 'invalid_message' })
  })

  it('starts the first question for the authenticated host', async () => {
    const joinCode = '100009'
    await initRoom(joinCode)

    const host = await connect(joinCode, { role: 'host', hostKey: TEST_HOST_KEY })
    host.send(JSON.stringify({ type: 'host.start' }))

    expect(await nextMessage(host)).toMatchObject({
      type: 'view',
      view: { role: 'host', phase: 'question' },
    })
  })

  it('sends a typed error for an unknown room', async () => {
    const socket = await connect('999999')
    expect(await nextMessage(socket)).toMatchObject({ type: 'error', code: 'game_not_found' })
  })
})

describe('GameRoom Durable Object', () => {
  it('refuses to initialise a room that is already live', async () => {
    const joinCode = '100010'
    expect(await initRoom(joinCode)).toEqual({ ok: true })

    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(joinCode))
    const second = await stub.initRoom({
      joinCode,
      hostKeyHash: 'c'.repeat(64),
      quiz: makeQuiz({ id: 'another-quiz' }),
    })

    const decoded = Schema.decodeUnknownResult(RoomInitResultSchema)(second)
    if (Result.isFailure(decoded)) {
      throw new Error(String(decoded.failure))
    }
    expect(decoded.success).toEqual({ ok: false, code: 'game_already_live' })
  })

  it('reports room status through GET /games/:code', async () => {
    const joinCode = '100011'
    await initRoom(joinCode)

    const response = await fetchApp(`/games/${joinCode}`)
    expect(response.status).toBe(200)

    const status = decodeGameStatus(await response.json())
    expect(status.joinCode).toBe(joinCode)
    expect(status.phase).toBe('lobby')
    expect(status.canJoin).toBe(true)
    expect(status.playerCount).toBe(0)
    expect(status.maxPlayers).toBe(200)
  })

  it('returns a typed 404 for an unknown join code', async () => {
    const response = await fetchApp('/games/999998')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: 'game_not_found',
      message: 'no game for code 999998',
    })
  })

  it('rejects a non-numeric join code', async () => {
    const response = await fetchApp('/games/abc')
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'invalid_request' })
  })
})
