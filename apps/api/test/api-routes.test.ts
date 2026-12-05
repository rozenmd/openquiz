import { ApiErrorSchema, QuizListResponseSchema } from '@openquiz/shared'
import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { TEST_HOST_KEY, fetchApp } from './helpers'

const authHeaders = { Authorization: `Bearer ${TEST_HOST_KEY}` }

function decodeError(body: unknown) {
  const decoded = Schema.decodeUnknownResult(ApiErrorSchema)(body)
  if (Result.isFailure(decoded)) {
    throw new Error(String(decoded.failure))
  }
  return decoded.success
}

describe('host authentication', () => {
  it('rejects quiz routes without a host key', async () => {
    const response = await fetchApp('/quizzes')

    expect(response.status).toBe(401)
    expect(decodeError(await response.json())).toEqual({
      error: 'unauthorized',
      message: 'a host key is required',
    })
  })

  it('rejects a malformed host key', async () => {
    const response = await fetchApp('/quizzes', {
      headers: { Authorization: 'Bearer not-a-host-key' },
    })

    expect(response.status).toBe(401)
  })
})

describe('quiz routes', () => {
  it('lists the host quizzes through the Effect service and the Durable Object', async () => {
    const response = await fetchApp('/quizzes', { headers: authHeaders })

    expect(response.status).toBe(200)
    const decoded = Schema.decodeUnknownResult(QuizListResponseSchema)(await response.json())
    if (Result.isFailure(decoded)) {
      throw new Error(String(decoded.failure))
    }
    expect(decoded.success.quizzes).toEqual([])
  })

  it('returns a typed not_implemented until quiz storage lands', async () => {
    const response = await fetchApp('/quizzes', {
      method: 'POST',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Solar system',
        questions: [
          {
            text: 'Which planet is closest to the sun?',
            choices: ['Mercury', 'Venus'],
            correctChoiceIndex: 0,
          },
        ],
      }),
    })

    expect(response.status).toBe(501)
    expect(decodeError(await response.json())).toMatchObject({ error: 'not_implemented' })
  })

  it('rejects an invalid quiz body before touching the Durable Object', async () => {
    const response = await fetchApp('/quizzes', {
      method: 'POST',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'No questions', questions: [] }),
    })

    expect(response.status).toBe(400)
    expect(decodeError(await response.json())).toMatchObject({ error: 'invalid_request' })
  })
})

describe('game routes', () => {
  it('requires a host key to create a game', async () => {
    const response = await fetchApp('/games', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quizId: 'quiz-1' }),
    })

    expect(response.status).toBe(401)
  })

  it('propagates the quiz service typed error when creating a game', async () => {
    const response = await fetchApp('/games', {
      method: 'POST',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ quizId: 'quiz-1' }),
    })

    expect(response.status).toBe(501)
    expect(decodeError(await response.json())).toMatchObject({ error: 'not_implemented' })
  })
})
