import type { HealthResponse } from '@openquiz/shared'
import { Effect } from 'effect'
import { Hono } from 'hono'
import type { ApiEnv } from './env'
import { createGamesRouter, createRoomsRouter } from './rooms/router'
import type { AppRuntime } from './runtime'
import { createQuizzesRouter } from './quizzes/router'
import { HealthService } from './services/health'

/**
 * Builds the Hono app around an Effect runtime.
 *
 * The pattern for every Effect-backed route:
 *   1. `Service.use(...)` selects the service and returns an `Effect`.
 *   2. Handle the effect's typed errors with `Effect.catchTag` (or
 *      `Effect.match`) and map them to HTTP status codes here.
 *   3. Return the success value with `c.json(value satisfies ResponseType)` so
 *      the shared schema and the handler cannot drift apart.
 *
 * Keep effects out of the global scope: build and run them inside a handler.
 */
export function createApp(runtime: AppRuntime) {
  const app = new Hono<{ Bindings: ApiEnv }>()

  app.get('/health', async (c) => {
    const result = await runtime.runPromise(
      HealthService.use((health) => health.check).pipe(
        Effect.map((health) => ({ ok: true as const, health })),
        Effect.catchTag('HealthCheckError', (error) =>
          Effect.succeed({ ok: false as const, error }),
        ),
      ),
    )

    if (!result.ok) {
      return c.json({ error: result.error._tag, message: result.error.message }, 500)
    }

    return c.json(result.health satisfies HealthResponse)
  })

  app.route('/quizzes', createQuizzesRouter(runtime))
  app.route('/games', createGamesRouter(runtime))
  app.route('/rooms', createRoomsRouter())

  return app
}
