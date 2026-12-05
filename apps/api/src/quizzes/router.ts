import { QuizInputSchema, type QuizListResponse, type QuizResponse } from '@openquiz/shared'
import { Result, Schema } from 'effect'
import { Hono } from 'hono'
import type { ApiEnv } from '../env'
import { apiError, readHostKey } from '../http'
import { runRoute, type AppRuntime } from '../runtime'
import { QuizLibraryService } from './quiz-service'

/**
 * Quiz CRUD for the calling host. Worker D owns this directory and replaces
 * the `not_implemented` results from the `QuizLibrary` Durable Object with real
 * SQLite queries; the routes and contracts stay as they are.
 */
export function createQuizzesRouter(runtime: AppRuntime) {
  const quizzes = new Hono<{ Bindings: ApiEnv }>()

  quizzes.get('/', async (c) => {
    const hostKey = readHostKey(c)
    if (hostKey === undefined) return apiError(c, 'unauthorized', 'a host key is required')

    const outcome = await runRoute(
      runtime,
      c.env,
      QuizLibraryService.use((library) => library.list(hostKey)),
    )
    if (!outcome.ok) return apiError(c, outcome.error.code, outcome.error.message)

    return c.json({ quizzes: outcome.value } satisfies QuizListResponse)
  })

  quizzes.post('/', async (c) => {
    const hostKey = readHostKey(c)
    if (hostKey === undefined) return apiError(c, 'unauthorized', 'a host key is required')

    const decoded = Schema.decodeUnknownResult(QuizInputSchema)(await readJson(c.req.raw))
    if (Result.isFailure(decoded)) return apiError(c, 'invalid_request', decoded.failure.message)

    const outcome = await runRoute(
      runtime,
      c.env,
      QuizLibraryService.use((library) => library.create(hostKey, decoded.success)),
    )
    if (!outcome.ok) return apiError(c, outcome.error.code, outcome.error.message)

    return c.json({ quiz: outcome.value } satisfies QuizResponse, 201)
  })

  quizzes.get('/:quizId', async (c) => {
    const hostKey = readHostKey(c)
    if (hostKey === undefined) return apiError(c, 'unauthorized', 'a host key is required')

    const outcome = await runRoute(
      runtime,
      c.env,
      QuizLibraryService.use((library) => library.get(hostKey, c.req.param('quizId'))),
    )
    if (!outcome.ok) return apiError(c, outcome.error.code, outcome.error.message)
    if (outcome.value === null) return apiError(c, 'quiz_not_found', 'no quiz with that id')

    return c.json({ quiz: outcome.value } satisfies QuizResponse)
  })

  quizzes.put('/:quizId', async (c) => {
    const hostKey = readHostKey(c)
    if (hostKey === undefined) return apiError(c, 'unauthorized', 'a host key is required')

    const decoded = Schema.decodeUnknownResult(QuizInputSchema)(await readJson(c.req.raw))
    if (Result.isFailure(decoded)) return apiError(c, 'invalid_request', decoded.failure.message)

    const outcome = await runRoute(
      runtime,
      c.env,
      QuizLibraryService.use((library) =>
        library.update(hostKey, c.req.param('quizId'), decoded.success),
      ),
    )
    if (!outcome.ok) return apiError(c, outcome.error.code, outcome.error.message)
    if (outcome.value === null) return apiError(c, 'quiz_not_found', 'no quiz with that id')

    return c.json({ quiz: outcome.value } satisfies QuizResponse)
  })

  quizzes.delete('/:quizId', async (c) => {
    const hostKey = readHostKey(c)
    if (hostKey === undefined) return apiError(c, 'unauthorized', 'a host key is required')

    const outcome = await runRoute(
      runtime,
      c.env,
      QuizLibraryService.use((library) => library.remove(hostKey, c.req.param('quizId'))),
    )
    if (!outcome.ok) return apiError(c, outcome.error.code, outcome.error.message)
    if (!outcome.value) return apiError(c, 'quiz_not_found', 'no quiz with that id')

    return c.body(null, 204)
  })

  return quizzes
}

/** Reads a JSON body, returning `undefined` for malformed input. */
async function readJson(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown
  } catch {
    return undefined
  }
}
