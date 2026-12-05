import type { QuizListResponse } from '@openquiz/shared'
import { describe, expect, it } from 'vite-plus/test'
import type { ApiTransport } from './api'
import { requestJson, requestVoid } from './api'
import { QuizListResponseSchema } from '@openquiz/shared'

const validBody: QuizListResponse = { quizzes: [] }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const unauthorizedTransport: ApiTransport = async () =>
  jsonResponse({ error: 'unauthorized', message: 'a host key is required' }, 401)

const textErrorTransport: ApiTransport = async () => new Response('boom', { status: 500 })

const badShapeTransport: ApiTransport = async () => jsonResponse({ quizzes: 'nope' })

const failingTransport: ApiTransport = async () => {
  throw new Error('connection refused')
}

const noContentTransport: ApiTransport = async () => new Response(null, { status: 204 })

const notFoundTransport: ApiTransport = async () =>
  jsonResponse({ error: 'quiz_not_found', message: 'no quiz with that id' }, 404)

describe('requestJson', () => {
  it('forwards the host key and decodes the response', async () => {
    let seenInit: RequestInit | undefined
    const transport: ApiTransport = async (_path, init) => {
      seenInit = init
      return jsonResponse(validBody)
    }

    const result = await requestJson(
      QuizListResponseSchema,
      '/quizzes',
      { hostKey: 'a'.repeat(64) },
      transport,
    )

    expect(result).toEqual({ ok: true, value: validBody })
    const headers = new Headers(seenInit?.headers)
    expect(headers.get('authorization')).toBe(`Bearer ${'a'.repeat(64)}`)
  })

  it('sends a JSON body for writes', async () => {
    let seenInit: RequestInit | undefined
    const transport: ApiTransport = async (_path, init) => {
      seenInit = init
      return jsonResponse(validBody)
    }

    await requestJson(
      QuizListResponseSchema,
      '/quizzes',
      { method: 'POST', body: { title: 'x' } },
      transport,
    )

    expect(seenInit?.method).toBe('POST')
    expect(seenInit?.body).toBe(JSON.stringify({ title: 'x' }))
    expect(new Headers(seenInit?.headers).get('content-type')).toBe('application/json')
  })

  it('maps a typed API error body to a result', async () => {
    const result = await requestJson(QuizListResponseSchema, '/quizzes', {}, unauthorizedTransport)

    expect(result).toEqual({
      ok: false,
      status: 401,
      code: 'unauthorized',
      message: 'a host key is required',
    })
  })

  it('reports a non-JSON error body', async () => {
    const result = await requestJson(QuizListResponseSchema, '/quizzes', {}, textErrorTransport)

    expect(result).toMatchObject({ ok: false, status: 500, code: 'internal' })
  })

  it('reports a body that does not match the schema', async () => {
    const result = await requestJson(QuizListResponseSchema, '/quizzes', {}, badShapeTransport)

    expect(result).toMatchObject({ ok: false, code: 'internal' })
  })

  it('reports a transport failure', async () => {
    const result = await requestJson(QuizListResponseSchema, '/quizzes', {}, failingTransport)

    expect(result).toMatchObject({ ok: false, code: 'internal', status: 0 })
    if (!result.ok) {
      expect(result.message).toContain('connection refused')
    }
  })
})

describe('requestVoid', () => {
  it('accepts an empty success response', async () => {
    const result = await requestVoid('/quizzes/one', { method: 'DELETE' }, noContentTransport)

    expect(result).toEqual({ ok: true, value: null })
  })

  it('maps a typed error response', async () => {
    const result = await requestVoid('/quizzes/one', { method: 'DELETE' }, notFoundTransport)

    expect(result).toEqual({
      ok: false,
      status: 404,
      code: 'quiz_not_found',
      message: 'no quiz with that id',
    })
  })
})
