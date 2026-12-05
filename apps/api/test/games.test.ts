import type { Quiz } from '@openquiz/shared'
import {
  ApiErrorSchema,
  GameResponseSchema,
  JOIN_CODE_ATTEMPTS,
  QuizResponseSchema,
  hashHostKey,
} from '@openquiz/shared'
import { Layer, ManagedRuntime, Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { env } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import { createApp } from '../src/app'
import { createGameRoomsServiceLayer } from '../src/rooms/room-service'
import { HealthService } from '../src/services/health'
import { QuizLibraryService } from '../src/quizzes/quiz-service'
import { ORIGIN, connect, fetchApp, initRoom, makeQuiz, nextMessage } from './helpers'

function hostKey(number: number): string {
  return number.toString(16).padStart(64, '0')
}

function authHeaders(key: string) {
  return { Authorization: `Bearer ${key}`, 'content-type': 'application/json' }
}

function decodeGame(body: unknown) {
  const decoded = Schema.decodeUnknownResult(GameResponseSchema)(body)
  if (Result.isFailure(decoded)) {
    throw new Error(`GameResponse did not match the schema: ${String(decoded.failure)}`)
  }
  return decoded.success.game
}

function decodeApiError(body: unknown) {
  const decoded = Schema.decodeUnknownResult(ApiErrorSchema)(body)
  if (Result.isFailure(decoded)) {
    throw new Error(`ApiError did not match the schema: ${String(decoded.failure)}`)
  }
  return decoded.success
}

function decodeQuiz(body: unknown): Quiz {
  const decoded = Schema.decodeUnknownResult(QuizResponseSchema)(body)
  if (Result.isFailure(decoded)) {
    throw new Error(`QuizResponse did not match the schema: ${String(decoded.failure)}`)
  }
  return decoded.success.quiz
}

async function createQuiz(key: string, title = 'Solar system'): Promise<Quiz> {
  const response = await fetchApp('/quizzes', {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify({
      title,
      questions: [
        {
          text: 'Which planet is closest to the sun?',
          choices: ['Mercury', 'Venus', 'Earth'],
          correctChoiceIndex: 0,
        },
        {
          text: 'Which planet is largest?',
          choices: ['Earth', 'Jupiter'],
          correctChoiceIndex: 1,
        },
      ],
    }),
  })
  expect(response.status).toBe(201)
  return decodeQuiz(await response.json())
}

async function createGame(key: string, quizId: string): Promise<Response> {
  return fetchApp('/games', {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify({ quizId }),
  })
}

async function libraryStub(key: string) {
  const hash = await hashHostKey(key)
  return env.QUIZ_LIBRARY.get(env.QUIZ_LIBRARY.idFromName(hash))
}

/**
 * Builds the real Hono app around a room service whose join code generator is
 * scripted, so a collision with an existing room can be forced deterministically.
 */
function scriptedApp(codes: ReadonlyArray<string>) {
  let index = 0
  const runtime = ManagedRuntime.make(
    Layer.mergeAll(
      HealthService.layer,
      QuizLibraryService.layer,
      createGameRoomsServiceLayer({
        makeJoinCode: () => {
          const code = codes[index]
          index += 1
          if (code === undefined) {
            throw new Error('the test scripted more join codes than it provided')
          }
          return code
        },
      }),
    ),
  )
  return {
    app: createApp(runtime),
    dispose: () => runtime.dispose(),
  }
}

describe('POST /games', () => {
  it('creates a game from the host quiz and reports it through GET /games/:code', async () => {
    const key = hostKey(0x10)
    const quiz = await createQuiz(key, 'Planets')

    const response = await createGame(key, quiz.id)
    expect(response.status).toBe(201)
    const game = decodeGame(await response.json())

    expect(game.joinCode).toMatch(/^\d{6}$/)
    expect(game.phase).toBe('lobby')
    expect(game.quizTitle).toBe('Planets')
    expect(game.questionCount).toBe(2)
    expect(game.playerCount).toBe(0)
    expect(game.maxPlayers).toBe(200)
    expect(game.canJoin).toBe(true)
    expect(game.joinBlockedReason).toBeUndefined()

    const status = await fetchApp(`/games/${game.joinCode}`)
    expect(status.status).toBe(200)
    expect(decodeGame(await status.json())).toEqual(game)
  })

  it('creates a game a player can join over the WebSocket', async () => {
    const key = hostKey(0x11)
    const quiz = await createQuiz(key, 'Joinable')
    const created = decodeGame(await (await createGame(key, quiz.id)).json())

    const socket = await connect(created.joinCode)
    socket.send(
      JSON.stringify({
        type: 'player.join',
        nickname: 'Ada',
        playerToken: 'a'.repeat(64),
      }),
    )

    const message = await nextMessage(socket)
    expect(message.type).toBe('view')
    if (
      message.type !== 'view' ||
      message.view.role !== 'player' ||
      message.view.phase !== 'lobby'
    ) {
      throw new Error('expected a player lobby view')
    }
    expect(message.view.quizTitle).toBe('Joinable')
    expect(message.view.questionCount).toBe(2)
    expect(message.view.players.map((player) => player.nickname)).toEqual(['Ada'])

    const status = decodeGame(await (await fetchApp(`/games/${created.joinCode}`)).json())
    expect(status.playerCount).toBe(1)
    expect(status.canJoin).toBe(true)
  })

  it('rejects an unknown quiz id with the typed not-found error', async () => {
    const response = await createGame(hostKey(0x12), 'not-a-quiz')

    expect(response.status).toBe(404)
    expect(decodeApiError(await response.json())).toMatchObject({ error: 'quiz_not_found' })
  })

  it('rejects a quiz owned by another host', async () => {
    const owner = hostKey(0x13)
    const quiz = await createQuiz(owner)

    const response = await createGame(hostKey(0x14), quiz.id)

    expect(response.status).toBe(404)
    expect(decodeApiError(await response.json())).toMatchObject({ error: 'quiz_not_found' })
  })

  it('rejects a quiz with no questions as unplayable', async () => {
    const key = hostKey(0x15)
    const stub = await libraryStub(key)
    const now = Date.now()

    // `POST /quizzes` cannot create this state; seed it directly to prove the
    // game service refuses to start an empty quiz even if storage is corrupt.
    await runInDurableObject(stub, (_instance, state) => {
      state.storage.sql
        .exec(
          'INSERT INTO quiz (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)',
          'empty-quiz',
          'Empty',
          now,
          now,
        )
        .toArray()
    })

    const response = await createGame(key, 'empty-quiz')

    expect(response.status).toBe(400)
    expect(decodeApiError(await response.json())).toMatchObject({ error: 'invalid_request' })
  })
})

describe('join code allocation', () => {
  it('retries with a fresh code when the first room is already live', async () => {
    const key = hostKey(0x20)
    const quiz = await createQuiz(key, 'Retry')
    const taken = '900001'
    const free = '900002'
    await initRoom(taken, makeQuiz({ title: 'Already running' }))

    const scripted = scriptedApp([taken, free])
    try {
      const response = await scripted.app.fetch(
        new Request(`${ORIGIN}/games`, {
          method: 'POST',
          headers: authHeaders(key),
          body: JSON.stringify({ quizId: quiz.id }),
        }),
        env,
      )

      expect(response.status).toBe(201)
      expect(decodeGame(await response.json()).joinCode).toBe(free)

      // The occupied room was not overwritten.
      const existing = decodeGame(await (await fetchApp(`/games/${taken}`)).json())
      expect(existing.quizTitle).toBe('Already running')
      expect(existing.questionCount).toBe(1)

      const allocated = decodeGame(await (await fetchApp(`/games/${free}`)).json())
      expect(allocated.quizTitle).toBe('Retry')
    } finally {
      await scripted.dispose()
    }
  })

  it('returns the typed join_code_taken error when every attempt collides', async () => {
    const key = hostKey(0x21)
    const quiz = await createQuiz(key, 'Exhausted')
    const taken = '900003'
    await initRoom(taken, makeQuiz({ title: 'Occupied' }))

    const scripted = scriptedApp(Array.from({ length: JOIN_CODE_ATTEMPTS }, () => taken))
    try {
      const response = await scripted.app.fetch(
        new Request(`${ORIGIN}/games`, {
          method: 'POST',
          headers: authHeaders(key),
          body: JSON.stringify({ quizId: quiz.id }),
        }),
        env,
      )

      expect(response.status).toBe(409)
      const error = decodeApiError(await response.json())
      expect(error.error).toBe('join_code_taken')
      expect(error.message).toContain(String(JOIN_CODE_ATTEMPTS))
    } finally {
      await scripted.dispose()
    }
  })
})

describe('GET /games/:code', () => {
  it('rejects malformed join codes', async () => {
    const response = await fetchApp('/games/not-a-code')

    expect(response.status).toBe(400)
    expect(decodeApiError(await response.json())).toMatchObject({ error: 'invalid_request' })
  })

  it('returns the typed not-found error for an unused code', async () => {
    const response = await fetchApp('/games/123456')

    expect(response.status).toBe(404)
    expect(decodeApiError(await response.json())).toMatchObject({ error: 'game_not_found' })
  })
})
