import type { Quiz, QuizInput, QuizSummary } from '@openquiz/shared'
import { hashHostKey } from '@openquiz/shared'
import { Context, Effect, Layer } from 'effect'
import { EnvService } from '../services/env'
import { ApiServiceError, describeCause } from '../services/api-error'
import { callRpc } from '../services/rpc'

/**
 * Reference Effect service backed by a Durable Object. Follow this shape when
 * adding quiz or room services:
 *
 *  1. The service interface declares plain Effect methods with
 *     `ApiServiceError` in the error channel.
 *  2. The layer is a singleton; it does not capture bindings.
 *  3. Each method `yield* EnvService` to read bindings and talks to the DO
 *     through a typed RPC call (`callRpc` unwraps the `RpcResult`).
 *
 * The quiz library object id is derived from the host key hash, so the DO is
 * already host-scoped; accounts can replace host keys without touching the DO.
 */
export class QuizLibraryService extends Context.Service<
  QuizLibraryService,
  {
    readonly list: (
      hostKey: string,
    ) => Effect.Effect<ReadonlyArray<QuizSummary>, ApiServiceError, EnvService>
    readonly create: (
      hostKey: string,
      input: QuizInput,
    ) => Effect.Effect<Quiz, ApiServiceError, EnvService>
    readonly get: (
      hostKey: string,
      quizId: string,
    ) => Effect.Effect<Quiz | null, ApiServiceError, EnvService>
    readonly update: (
      hostKey: string,
      quizId: string,
      input: QuizInput,
      expectedUpdatedAt?: number,
    ) => Effect.Effect<Quiz | null, ApiServiceError, EnvService>
    readonly remove: (
      hostKey: string,
      quizId: string,
    ) => Effect.Effect<boolean, ApiServiceError, EnvService>
  }
>()('openquiz/api/QuizLibraryService') {
  static readonly layer = Layer.succeed(
    QuizLibraryService,
    QuizLibraryService.of({
      list: (hostKey) =>
        Effect.gen(function* () {
          const stub = yield* libraryStub(hostKey)
          return yield* callRpc(() => stub.listQuizzes())
        }),
      create: (hostKey, input) =>
        Effect.gen(function* () {
          const stub = yield* libraryStub(hostKey)
          return yield* callRpc(() => stub.createQuiz(input))
        }),
      get: (hostKey, quizId) =>
        Effect.gen(function* () {
          const stub = yield* libraryStub(hostKey)
          return yield* callRpc(() => stub.getQuiz(quizId))
        }),
      update: (hostKey, quizId, input, expectedUpdatedAt) =>
        Effect.gen(function* () {
          const stub = yield* libraryStub(hostKey)
          return yield* callRpc(() => stub.updateQuiz(quizId, input, expectedUpdatedAt))
        }),
      remove: (hostKey, quizId) =>
        Effect.gen(function* () {
          const stub = yield* libraryStub(hostKey)
          return yield* callRpc(() => stub.deleteQuiz(quizId))
        }),
    }),
  )
}

/** Resolves the host's quiz library DO stub from the host key. */
const libraryStub = Effect.fnUntraced(function* (hostKey: string) {
  const env = yield* EnvService
  const hash = yield* Effect.tryPromise({
    try: () => hashHostKey(hostKey),
    catch: (cause) => new ApiServiceError({ code: 'internal', message: describeCause(cause) }),
  })
  return env.QUIZ_LIBRARY.get(env.QUIZ_LIBRARY.idFromName(hash))
})
