import { Schema } from 'effect'
import { QuizIdSchema, TimestampSchema } from './common'
import { GameStatusSchema } from './game'
import { QuizInputSchema, QuizSchema, QuizSummarySchema } from './quiz'

/**
 * REST surface. Every host-scoped route authenticates with
 * `Authorization: Bearer <hostKey>`; the web Worker reads the httpOnly
 * `openquiz_host` cookie and adds that header when it calls the API, so the
 * secret never reaches browser JavaScript. Replacing host keys with accounts
 * later only changes what the API accepts in that header.
 */

/** `GET /quizzes` */
export const QuizListResponseSchema = Schema.Struct({
  quizzes: Schema.Array(QuizSummarySchema),
})
export type QuizListResponse = typeof QuizListResponseSchema.Type

/** `POST /quizzes` (body: `QuizInput`) and `GET`/`PUT /quizzes/:quizId`. */
export const QuizResponseSchema = Schema.Struct({
  quiz: QuizSchema,
})
export type QuizResponse = typeof QuizResponseSchema.Type

/**
 * Body of `PUT /quizzes/:quizId`: the full quiz input plus an optional
 * optimistic-concurrency precondition. When `expectedUpdatedAt` matches the
 * stored quiz's `updatedAt`, the replace applies; otherwise the API returns
 * `quiz_conflict` and writes nothing. Omitting it keeps the original
 * unconditional replace for existing callers.
 */
export const UpdateQuizRequestSchema = Schema.Struct({
  ...QuizInputSchema.fields,
  expectedUpdatedAt: Schema.optionalKey(TimestampSchema),
})
export type UpdateQuizRequest = typeof UpdateQuizRequestSchema.Type

/** `POST /games` body. The room snapshots the quiz, so later edits do not matter. */
export const CreateGameRequestSchema = Schema.Struct({
  quizId: QuizIdSchema,
})
export type CreateGameRequest = typeof CreateGameRequestSchema.Type

/** `POST /games` and `GET /games/:joinCode`. */
export const GameResponseSchema = Schema.Struct({
  game: GameStatusSchema,
})
export type GameResponse = typeof GameResponseSchema.Type

/**
 * Route builders shared by the web app, the API and the tests so the paths
 * cannot drift. `DELETE /quizzes/:quizId` returns 204 with no body.
 */
export const apiPaths = {
  quizzes: '/quizzes',
  quiz: (quizId: string) => `/quizzes/${encodeURIComponent(quizId)}`,
  games: '/games',
  game: (joinCode: string) => `/games/${encodeURIComponent(joinCode)}`,
  roomSocket: (joinCode: string) => `/rooms/${encodeURIComponent(joinCode)}/ws`,
} as const
