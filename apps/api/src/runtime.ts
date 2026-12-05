import { Effect, Layer, ManagedRuntime } from 'effect'
import type { ApiEnv } from './env'
import { GameRoomsService } from './rooms/room-service'
import { QuizLibraryService } from './quizzes/quiz-service'
import { ApiServiceError } from './services/api-error'
import { EnvService } from './services/env'
import { HealthService } from './services/health'

/**
 * Every API service layer is merged here. Adding a service means adding its
 * layer to this list; routes then select it with `Service.use(...)` and every
 * type stays checked.
 */
export const AppLayer = Layer.mergeAll(
  HealthService.layer,
  QuizLibraryService.layer,
  GameRoomsService.layer,
)

// Shared across runtime instances so layers are memoised once per isolate.
const appMemoMap = Layer.makeMemoMapUnsafe()

export const appRuntime = ManagedRuntime.make(AppLayer, { memoMap: appMemoMap })

export type AppRuntime = typeof appRuntime
export type AppServices = Layer.Success<typeof AppLayer>

export type RouteOutcome<A> =
  | { readonly ok: true; readonly value: A }
  | { readonly ok: false; readonly error: ApiServiceError }

/**
 * Runs a route effect on the app runtime with the request's bindings provided.
 * The `EnvService` provision is the only per-request work; layers stay
 * memoised for the isolate.
 */
export async function runRoute<A>(
  runtime: AppRuntime,
  env: ApiEnv,
  effect: Effect.Effect<A, ApiServiceError, AppServices | EnvService>,
): Promise<RouteOutcome<A>> {
  return runtime.runPromise(
    effect.pipe(
      Effect.map((value): RouteOutcome<A> => ({ ok: true, value })),
      Effect.catchTag(
        'ApiServiceError',
        (error): Effect.Effect<RouteOutcome<A>> => Effect.succeed({ ok: false, error }),
      ),
      Effect.provideService(EnvService, env),
    ),
  )
}
