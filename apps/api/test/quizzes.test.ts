import type { Quiz, QuizInput } from '@openquiz/shared'
import {
  ApiErrorSchema,
  MAX_QUIZZES_PER_HOST,
  QuizListResponseSchema,
  QuizResponseSchema,
  hashHostKey,
} from '@openquiz/shared'
import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { env } from 'cloudflare:workers'
import { evictDurableObject, runInDurableObject } from 'cloudflare:test'
import { fetchApp } from './helpers'

/**
 * A distinct but syntactically valid host key per test, so each test gets its
 * own `QuizLibrary` object instead of sharing state with its neighbours.
 */
function hostKey(number: number): string {
  return number.toString(16).padStart(64, '0')
}

function authHeaders(key: string) {
  return { Authorization: `Bearer ${key}`, 'content-type': 'application/json' }
}

function decodeQuizResponse(body: unknown): Quiz {
  const decoded = Schema.decodeUnknownResult(QuizResponseSchema)(body)
  if (Result.isFailure(decoded)) {
    throw new Error(`QuizResponse did not match the schema: ${String(decoded.failure)}`)
  }
  return decoded.success.quiz
}

function decodeQuizList(body: unknown) {
  const decoded = Schema.decodeUnknownResult(QuizListResponseSchema)(body)
  if (Result.isFailure(decoded)) {
    throw new Error(`QuizListResponse did not match the schema: ${String(decoded.failure)}`)
  }
  return decoded.success.quizzes
}

function decodeApiError(body: unknown) {
  const decoded = Schema.decodeUnknownResult(ApiErrorSchema)(body)
  if (Result.isFailure(decoded)) {
    throw new Error(`ApiError did not match the schema: ${String(decoded.failure)}`)
  }
  return decoded.success
}

interface QuestionPayload {
  readonly text: string
  readonly choices: ReadonlyArray<string>
  readonly correctChoiceIndex: number
  readonly timeLimitSeconds?: number
}

interface QuizPayload {
  readonly title: string
  readonly questions: ReadonlyArray<QuestionPayload>
}

function question(overrides: Partial<QuestionPayload> = {}): QuestionPayload {
  return {
    text: 'Which planet is closest to the sun?',
    choices: ['Mercury', 'Venus', 'Earth'],
    correctChoiceIndex: 0,
    ...overrides,
  }
}

function quizPayload(overrides: Partial<QuizPayload> = {}): QuizPayload {
  return { title: 'Solar system', questions: [question()], ...overrides }
}

async function postQuiz(key: string, body: unknown): Promise<Response> {
  return fetchApp('/quizzes', {
    method: 'POST',
    headers: authHeaders(key),
    body: JSON.stringify(body),
  })
}

async function createQuiz(key: string, body: QuizPayload = quizPayload()): Promise<Quiz> {
  const response = await postQuiz(key, body)
  expect(response.status).toBe(201)
  return decodeQuizResponse(await response.json())
}

async function putQuiz(key: string, quizId: string, body: unknown): Promise<Response> {
  return fetchApp(`/quizzes/${quizId}`, {
    method: 'PUT',
    headers: authHeaders(key),
    body: JSON.stringify(body),
  })
}

function libraryStub(key: string) {
  return hashHostKey(key).then((hash) => env.QUIZ_LIBRARY.get(env.QUIZ_LIBRARY.idFromName(hash)))
}

describe('quiz lifecycle', () => {
  it('creates, reads, lists, replaces and deletes a quiz', async () => {
    const key = hostKey(1)
    const response = await postQuiz(
      key,
      quizPayload({
        title: 'Planets',
        questions: [
          question({ correctChoiceIndex: 2 }),
          question({ text: 'Which planet is largest?', choices: ['Earth', 'Jupiter'] }),
        ],
      }),
    )

    expect(response.status).toBe(201)
    const created = decodeQuizResponse(await response.json())
    expect(created.id.length).toBeGreaterThan(0)
    expect(created.title).toBe('Planets')
    expect(created.createdAt).toBeGreaterThan(0)
    expect(created.updatedAt).toBe(created.createdAt)
    expect(created.questions).toHaveLength(2)
    expect(created.questions[0]?.choices).toEqual([
      { index: 0, text: 'Mercury' },
      { index: 1, text: 'Venus' },
      { index: 2, text: 'Earth' },
    ])
    expect(created.questions[0]?.correctChoiceIndex).toBe(2)
    expect(created.questions[0]?.timeLimitSeconds).toBe(20)
    expect(created.questions[1]?.timeLimitSeconds).toBe(20)
    expect(created.questions[0]?.id).not.toBe(created.questions[1]?.id)

    const read = await fetchApp(`/quizzes/${created.id}`, { headers: authHeaders(key) })
    expect(read.status).toBe(200)
    expect(decodeQuizResponse(await read.json())).toEqual(created)

    const list = await fetchApp('/quizzes', { headers: authHeaders(key) })
    expect(list.status).toBe(200)
    expect(decodeQuizList(await list.json())).toEqual([
      {
        id: created.id,
        title: 'Planets',
        questionCount: 2,
        updatedAt: created.updatedAt,
      },
    ])

    const replacement = quizPayload({
      title: 'Planets, revised',
      questions: [question({ text: 'Which planet has rings?', choices: ['Mars', 'Saturn'] })],
    })
    const updatedResponse = await fetchApp(`/quizzes/${created.id}`, {
      method: 'PUT',
      headers: authHeaders(key),
      body: JSON.stringify(replacement),
    })
    expect(updatedResponse.status).toBe(200)
    const updated = decodeQuizResponse(await updatedResponse.json())

    expect(updated.id).toBe(created.id)
    expect(updated.title).toBe('Planets, revised')
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.updatedAt).toBeGreaterThan(created.updatedAt)
    expect(updated.questions).toHaveLength(1)
    expect(updated.questions[0]?.text).toBe('Which planet has rings?')
    expect(updated.questions[0]?.id).not.toBe(created.questions[0]?.id)

    const afterUpdate = await fetchApp('/quizzes', { headers: authHeaders(key) })
    expect(decodeQuizList(await afterUpdate.json())).toEqual([
      {
        id: updated.id,
        title: updated.title,
        questionCount: 1,
        updatedAt: updated.updatedAt,
      },
    ])

    const deleted = await fetchApp(`/quizzes/${created.id}`, {
      method: 'DELETE',
      headers: authHeaders(key),
    })
    expect(deleted.status).toBe(204)
    expect(await deleted.text()).toBe('')

    const gone = await fetchApp(`/quizzes/${created.id}`, { headers: authHeaders(key) })
    expect(gone.status).toBe(404)
    expect(decodeApiError(await gone.json())).toMatchObject({ error: 'quiz_not_found' })

    const deletedAgain = await fetchApp(`/quizzes/${created.id}`, {
      method: 'DELETE',
      headers: authHeaders(key),
    })
    expect(deletedAgain.status).toBe(404)
    expect(decodeApiError(await deletedAgain.json())).toMatchObject({ error: 'quiz_not_found' })

    const empty = await fetchApp('/quizzes', { headers: authHeaders(key) })
    expect(decodeQuizList(await empty.json())).toEqual([])
  })

  it('lists quizzes by most recently updated', async () => {
    const key = hostKey(2)
    const first = await createQuiz(key, quizPayload({ title: 'First' }))
    const second = await createQuiz(key, quizPayload({ title: 'Second' }))

    const seen = decodeQuizList(
      await (await fetchApp('/quizzes', { headers: authHeaders(key) })).json(),
    )
    expect(seen.map((summary) => summary.id)).toEqual([second.id, first.id])

    const response = await fetchApp(`/quizzes/${first.id}`, {
      method: 'PUT',
      headers: authHeaders(key),
      body: JSON.stringify(quizPayload({ title: 'First, revised' })),
    })
    expect(response.status).toBe(200)

    const reordered = decodeQuizList(
      await (await fetchApp('/quizzes', { headers: authHeaders(key) })).json(),
    )
    expect(reordered.map((summary) => summary.id)).toEqual([first.id, second.id])
    expect(reordered[0]?.title).toBe('First, revised')
  })

  it('accepts a quiz at every upper limit', async () => {
    const key = hostKey(3)
    const questions = Array.from({ length: 50 }, (_unused, index) =>
      question({
        text: `${String(index)}`.padEnd(300, 'x'),
        choices: ['a', 'b', 'c', 'd'].map((choice) => choice.padEnd(120, 'y')),
        correctChoiceIndex: 3,
        timeLimitSeconds: index % 2 === 0 ? 5 : 120,
      }),
    )
    const created = await createQuiz(key, quizPayload({ title: 'x'.repeat(100), questions }))

    expect(created.title).toHaveLength(100)
    expect(created.questions).toHaveLength(50)
    expect(created.questions[49]?.timeLimitSeconds).toBe(120)
    expect(created.questions[0]?.timeLimitSeconds).toBe(5)
  })
})

describe('quiz validation', () => {
  const cases: ReadonlyArray<readonly [string, QuizPayload | null]> = [
    ['a title shorter than the minimum', quizPayload({ title: '' })],
    ['a title longer than the maximum', quizPayload({ title: 'x'.repeat(101) })],
    ['a title with surrounding whitespace', quizPayload({ title: ' Solar system' })],
    [
      'a title with an unpaired UTF-16 surrogate',
      quizPayload({ title: `${'x'.repeat(99)}\ud800` }),
    ],
    [
      'a question text with an unpaired UTF-16 surrogate',
      quizPayload({ questions: [question({ text: 'Question \ud800' })] }),
    ],
    [
      'a choice text with an unpaired UTF-16 surrogate',
      quizPayload({ questions: [question({ choices: ['Mercury', 'Venus \udfff'] })] }),
    ],
    ['no questions', quizPayload({ questions: [] })],
    [
      'more than the maximum number of questions',
      quizPayload({ questions: Array.from({ length: 51 }, () => question()) }),
    ],
    ['an empty question text', quizPayload({ questions: [question({ text: '' })] })],
    [
      'a question text longer than the maximum',
      quizPayload({ questions: [question({ text: 'x'.repeat(301) })] }),
    ],
    ['fewer than two choices', quizPayload({ questions: [question({ choices: ['Only'] })] })],
    [
      'more than four choices',
      quizPayload({ questions: [question({ choices: ['a', 'b', 'c', 'd', 'e'] })] }),
    ],
    ['an empty choice text', quizPayload({ questions: [question({ choices: ['Mercury', ''] })] })],
    [
      'a choice text longer than the maximum',
      quizPayload({ questions: [question({ choices: ['Mercury', 'x'.repeat(121)] })] }),
    ],
    [
      'a correct choice outside the question choices',
      quizPayload({
        questions: [question({ choices: ['Mercury', 'Venus'], correctChoiceIndex: 2 })],
      }),
    ],
    [
      'a negative correct choice index',
      quizPayload({ questions: [question({ correctChoiceIndex: -1 })] }),
    ],
    [
      'a time limit below the minimum',
      quizPayload({ questions: [question({ timeLimitSeconds: 4 })] }),
    ],
    [
      'a time limit above the maximum',
      quizPayload({ questions: [question({ timeLimitSeconds: 121 })] }),
    ],
    ['a fractional time limit', quizPayload({ questions: [question({ timeLimitSeconds: 19.5 })] })],
    ['a body that is not a quiz object', null],
  ]

  for (const [name, body] of cases) {
    it(`rejects ${name}`, async () => {
      const key = hostKey(4)
      const response = await postQuiz(key, body)

      expect(response.status).toBe(400)
      const error = decodeApiError(await response.json())
      expect(error.error).toBe('invalid_request')
      expect(error.message.length).toBeGreaterThan(0)
    })
  }

  it('rejects invalid input again inside the Durable Object', async () => {
    const stub = await libraryStub(hostKey(5))
    // A client can bypass the editor and the route, so the object validates
    // again. `Reflect.set` mutates a well-typed payload at runtime the same way
    // an untyped RPC caller could send one.
    const input: QuizInput = {
      title: 'Valid title',
      questions: [
        {
          text: 'Valid question',
          choices: ['a', 'b'],
          correctChoiceIndex: 0,
          timeLimitSeconds: 20,
        },
      ],
    }
    Reflect.set(input, 'title', '')
    Reflect.set(input, 'questions', [])

    const result = await stub.createQuiz(input)
    expect(result).toMatchObject({ ok: false, code: 'invalid_request' })

    const surrogateInput: QuizInput = {
      title: 'Valid title',
      questions: [
        {
          text: 'Valid question',
          choices: ['a', 'b'],
          correctChoiceIndex: 0,
          timeLimitSeconds: 20,
        },
      ],
    }
    Reflect.set(surrogateInput, 'title', `${'x'.repeat(99)}\ud800`)

    const surrogateResult = await stub.createQuiz(surrogateInput)
    expect(surrogateResult).toMatchObject({ ok: false, code: 'invalid_request' })

    const missing = await stub.getQuiz('not-a-quiz')
    expect(missing).toEqual({ ok: true, value: null })
  })
})

describe('quiz host isolation', () => {
  it('never lets one host see or change another host quiz', async () => {
    const owner = hostKey(6)
    const stranger = hostKey(7)
    const quiz = await createQuiz(owner, quizPayload({ title: 'Owner only' }))

    const strangerList = await fetchApp('/quizzes', { headers: authHeaders(stranger) })
    expect(decodeQuizList(await strangerList.json())).toEqual([])

    const strangerRead = await fetchApp(`/quizzes/${quiz.id}`, {
      headers: authHeaders(stranger),
    })
    expect(strangerRead.status).toBe(404)
    expect(decodeApiError(await strangerRead.json())).toMatchObject({ error: 'quiz_not_found' })

    const strangerUpdate = await fetchApp(`/quizzes/${quiz.id}`, {
      method: 'PUT',
      headers: authHeaders(stranger),
      body: JSON.stringify(quizPayload({ title: 'Stolen' })),
    })
    expect(strangerUpdate.status).toBe(404)
    expect(decodeApiError(await strangerUpdate.json())).toMatchObject({ error: 'quiz_not_found' })

    const strangerDelete = await fetchApp(`/quizzes/${quiz.id}`, {
      method: 'DELETE',
      headers: authHeaders(stranger),
    })
    expect(strangerDelete.status).toBe(404)
    expect(decodeApiError(await strangerDelete.json())).toMatchObject({ error: 'quiz_not_found' })

    const ownerRead = await fetchApp(`/quizzes/${quiz.id}`, { headers: authHeaders(owner) })
    expect(ownerRead.status).toBe(200)
    expect(decodeQuizResponse(await ownerRead.json())).toEqual(quiz)
  })
})

describe('quiz authentication', () => {
  const missingKeys: ReadonlyArray<readonly [string, Record<string, string>]> = [
    ['no authorization header', { 'content-type': 'application/json' }],
    ['a bearer token that is not hex', { Authorization: 'Bearer not-a-host-key' }],
    ['an uppercase bearer token', { Authorization: `Bearer ${'A'.repeat(64)}` }],
    ['a bearer token with the wrong length', { Authorization: `Bearer ${'a'.repeat(63)}` }],
    ['a non-bearer scheme', { Authorization: `Basic ${'a'.repeat(64)}` }],
  ]

  for (const [name, headers] of missingKeys) {
    it(`rejects ${name}`, async () => {
      const list = await fetchApp('/quizzes', { headers })
      expect(list.status).toBe(401)
      expect(decodeApiError(await list.json())).toMatchObject({ error: 'unauthorized' })

      const create = await fetchApp('/quizzes', {
        method: 'POST',
        headers,
        body: JSON.stringify(quizPayload()),
      })
      expect(create.status).toBe(401)

      const createGame = await fetchApp('/games', {
        method: 'POST',
        headers,
        body: JSON.stringify({ quizId: 'quiz-1' }),
      })
      expect(createGame.status).toBe(401)
    })
  }
})

describe('quiz library limits and persistence', () => {
  it('caps how many quizzes one host can keep', async () => {
    const key = hostKey(8)
    for (let index = 0; index < MAX_QUIZZES_PER_HOST; index += 1) {
      await createQuiz(key, quizPayload({ title: `Quiz ${String(index)}` }))
    }

    const rejected = await postQuiz(key, quizPayload({ title: 'One too many' }))
    expect(rejected.status).toBe(400)
    const error = decodeApiError(await rejected.json())
    expect(error.error).toBe('invalid_request')
    expect(error.message).toContain(String(MAX_QUIZZES_PER_HOST))

    const list = await fetchApp('/quizzes', { headers: authHeaders(key) })
    expect(decodeQuizList(await list.json())).toHaveLength(MAX_QUIZZES_PER_HOST)
  }, 60_000)

  it('keeps quizzes across a Durable Object eviction and re-runs migrations once', async () => {
    const key = hostKey(9)
    const quiz = await createQuiz(key, quizPayload({ title: 'Survives eviction' }))
    const stub = await libraryStub(key)

    const beforeEviction = await runInDurableObject(stub, (_instance, state) => {
      const versions = state.storage.sql
        .exec<{ version: number }>('SELECT version FROM schema_migration ORDER BY version')
        .toArray()
      return versions.map((row) => row.version)
    })
    expect(beforeEviction).toEqual([1])

    await evictDurableObject(stub)

    const read = await fetchApp(`/quizzes/${quiz.id}`, { headers: authHeaders(key) })
    expect(read.status).toBe(200)
    expect(decodeQuizResponse(await read.json())).toEqual(quiz)

    const afterEviction = await runInDurableObject(stub, (_instance, state) => {
      return state.storage.sql
        .exec<{ count: number }>('SELECT COUNT(*) AS count FROM quiz')
        .toArray()[0]?.count
    })
    expect(afterEviction).toBe(1)
  })
})

describe('quiz save preconditions', () => {
  it('accepts a save whose expectedUpdatedAt matches the stored quiz', async () => {
    const key = hostKey(0x30)
    const created = await createQuiz(key, quizPayload({ title: 'Before' }))

    const response = await putQuiz(key, created.id, {
      ...quizPayload({ title: 'After' }),
      expectedUpdatedAt: created.updatedAt,
    })

    expect(response.status).toBe(200)
    const updated = decodeQuizResponse(await response.json())
    expect(updated.id).toBe(created.id)
    expect(updated.title).toBe('After')
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.updatedAt).toBeGreaterThan(created.updatedAt)
  })

  it('returns quiz_conflict and writes nothing for a stale precondition', async () => {
    const key = hostKey(0x31)
    const created = await createQuiz(key, quizPayload({ title: 'Stored' }))

    const first = await putQuiz(key, created.id, {
      ...quizPayload({ title: 'First save' }),
      expectedUpdatedAt: created.updatedAt,
    })
    expect(first.status).toBe(200)
    const afterFirstSave = decodeQuizResponse(await first.json())

    const stale = await putQuiz(key, created.id, {
      ...quizPayload({ title: 'Stale save' }),
      expectedUpdatedAt: created.updatedAt,
    })
    expect(stale.status).toBe(409)
    expect(decodeApiError(await stale.json())).toMatchObject({
      error: 'quiz_conflict',
    })

    const read = await fetchApp(`/quizzes/${created.id}`, { headers: authHeaders(key) })
    expect(read.status).toBe(200)
    expect(decodeQuizResponse(await read.json())).toEqual(afterFirstSave)
  })

  it('still replaces unconditionally when expectedUpdatedAt is omitted', async () => {
    const key = hostKey(0x32)
    const created = await createQuiz(key, quizPayload({ title: 'Original' }))

    const response = await putQuiz(key, created.id, quizPayload({ title: 'Unconditional' }))
    expect(response.status).toBe(200)

    const updated = decodeQuizResponse(await response.json())
    expect(updated.title).toBe('Unconditional')
    expect(updated.updatedAt).toBeGreaterThan(created.updatedAt)
  })

  it('lets exactly one of two concurrent conditional saves win', async () => {
    const key = hostKey(0x33)
    const created = await createQuiz(key, quizPayload({ title: 'Base' }))

    const [left, right] = await Promise.all([
      putQuiz(key, created.id, {
        ...quizPayload({ title: 'Left' }),
        expectedUpdatedAt: created.updatedAt,
      }),
      putQuiz(key, created.id, {
        ...quizPayload({ title: 'Right' }),
        expectedUpdatedAt: created.updatedAt,
      }),
    ])

    expect([left.status, right.status].sort((a, b) => a - b)).toEqual([200, 409])
    const winner = left.status === 200 ? left : right
    const winnerQuiz = decodeQuizResponse(await winner.json())

    const read = await fetchApp(`/quizzes/${created.id}`, { headers: authHeaders(key) })
    const stored = decodeQuizResponse(await read.json())
    expect(stored).toEqual(winnerQuiz)
    expect(['Left', 'Right']).toContain(stored.title)
  })

  it('rejects a malformed expectedUpdatedAt', async () => {
    const key = hostKey(0x34)
    const created = await createQuiz(key)

    for (const expectedUpdatedAt of [-1, 1.5, 2 ** 53, 'yesterday', null]) {
      const response = await putQuiz(key, created.id, {
        ...quizPayload(),
        expectedUpdatedAt,
      })
      expect(response.status).toBe(400)
      expect(decodeApiError(await response.json())).toMatchObject({
        error: 'invalid_request',
      })
    }
  })

  it('rejects a malformed precondition again inside the Durable Object', async () => {
    const stub = await libraryStub(hostKey(0x35))
    const input: QuizInput = {
      title: 'Valid title',
      questions: [
        {
          text: 'Valid question',
          choices: ['a', 'b'],
          correctChoiceIndex: 0,
          timeLimitSeconds: 20,
        },
      ],
    }

    const result = await stub.updateQuiz('missing-quiz', input, -1)
    expect(result).toMatchObject({ ok: false, code: 'invalid_request' })

    // `Number.isInteger(2 ** 53)` is true, but the shared TimestampSchema only
    // accepts safe integers; the object must agree with the HTTP boundary.
    const unsafe = await stub.updateQuiz('missing-quiz', input, 2 ** 53)
    expect(unsafe).toMatchObject({ ok: false, code: 'invalid_request' })
  })
})
