import type { GameStatus, Quiz, RoomInitResult } from '@openquiz/shared'
import {
  JOIN_CODE_ATTEMPTS,
  MAX_PLAYERS_PER_ROOM,
  RoomInitResultSchema,
  generateJoinCode,
  hashHostKey,
} from '@openquiz/shared'
import { Context, Effect, Layer, Result, Schema } from 'effect'
import { ApiServiceError, describeCause } from '../services/api-error'
import { EnvService } from '../services/env'
import { callPromise } from '../services/rpc'
import { QuizLibraryService } from '../quizzes/quiz-service'

/**
 * Game creation and lookup. The room DO holds the live game; this service
 * resolves the quiz snapshot, derives the host key hash and allocates a join
 * code, retrying while a code is already in use. It also shows how one Effect
 * service calls another (`QuizLibraryService`) and a Durable Object
 * (`GAME_ROOM`) in the same method.
 */
export class GameRoomsService extends Context.Service<
  GameRoomsService,
  {
    readonly createGame: (
      hostKey: string,
      quizId: string,
    ) => Effect.Effect<GameStatus, ApiServiceError, EnvService | QuizLibraryService>
    readonly getGame: (
      joinCode: string,
    ) => Effect.Effect<GameStatus | null, ApiServiceError, EnvService>
  }
>()('openquiz/api/GameRoomsService') {
  /**
   * The production layer. A getter rather than a static field because the layer
   * factory references the class itself, which is not initialised yet while
   * static fields are evaluated.
   */
  static get layer(): Layer.Layer<GameRoomsService> {
    return defaultGameRoomsServiceLayer
  }
}

export interface GameRoomsServiceOptions {
  /**
   * Test seam: the join code generator. Production always uses the shared
   * `generateJoinCode`; tests script codes to force collisions deterministically.
   */
  readonly makeJoinCode?: () => string
}

/** Builds the room service layer, optionally with a scripted join code generator. */
export function createGameRoomsServiceLayer(
  options: GameRoomsServiceOptions = {},
): Layer.Layer<GameRoomsService> {
  const makeJoinCode = options.makeJoinCode ?? generateJoinCode

  return Layer.succeed(
    GameRoomsService,
    GameRoomsService.of({
      createGame: (hostKey, quizId) =>
        Effect.gen(function* () {
          const quiz = yield* QuizLibraryService.use((library) => library.get(hostKey, quizId))
          if (quiz === null) {
            return yield* new ApiServiceError({
              code: 'quiz_not_found',
              message: 'no quiz with that id belongs to this host',
            })
          }
          if (quiz.questions.length === 0) {
            return yield* new ApiServiceError({
              code: 'invalid_request',
              message: 'this quiz has no questions to play',
            })
          }
          return yield* createRoomForQuiz(hostKey, quiz, makeJoinCode)
        }),
      getGame: (joinCode) =>
        Effect.gen(function* () {
          const env = yield* EnvService
          const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(joinCode))
          return yield* callPromise(() => stub.getStatus())
        }),
    }),
  )
}

/** Production layer used by the app runtime. */
const defaultGameRoomsServiceLayer = createGameRoomsServiceLayer()

/** Retries with a fresh join code while a code is already taken. */
const createRoomForQuiz = Effect.fnUntraced(function* (
  hostKey: string,
  quiz: Quiz,
  makeJoinCode: () => string,
) {
  const env = yield* EnvService
  const hostKeyHash = yield* Effect.tryPromise({
    try: () => hashHostKey(hostKey),
    catch: (cause) => new ApiServiceError({ code: 'internal', message: describeCause(cause) }),
  })

  for (let attempt = 1; attempt <= JOIN_CODE_ATTEMPTS; attempt += 1) {
    const joinCode = makeJoinCode()
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(joinCode))
    // Workers RPC maps a union return type into a promise-ified shape, so the
    // value is re-validated with the shared schema at this boundary.
    const result = yield* callPromise(() =>
      readInitResult(stub.initRoom({ joinCode, hostKeyHash, quiz })),
    )

    if (result.ok) {
      // `initRoom` has already persisted the lobby with exactly this quiz
      // snapshot and no players, so the initial status is determined here.
      // A follow-up `getStatus` RPC could fail after the room exists and leave
      // a live room whose join code never reached the host.
      return {
        joinCode,
        phase: 'lobby',
        quizTitle: quiz.title,
        questionCount: quiz.questions.length,
        playerCount: 0,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
        canJoin: true,
      } satisfies GameStatus
    }

    if (result.code !== 'game_already_live') {
      return yield* new ApiServiceError({
        code: result.code,
        message: 'the game room rejected the quiz snapshot',
      })
    }
  }

  return yield* new ApiServiceError({
    code: 'join_code_taken',
    message: `could not allocate a free join code in ${JOIN_CODE_ATTEMPTS} attempts`,
  })
})

/** Re-validates a room-init result that crossed the RPC boundary. */
async function readInitResult(result: Promise<unknown>): Promise<RoomInitResult> {
  const decoded = Schema.decodeUnknownResult(RoomInitResultSchema)(await result)
  if (Result.isFailure(decoded)) {
    throw new Error('the game room returned an invalid init result')
  }
  return decoded.success
}
