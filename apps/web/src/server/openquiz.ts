import type { CreateGameRequest, QuizInput, UpdateQuizRequest } from '@openquiz/shared'
import {
  GameResponseSchema,
  QuizListResponseSchema,
  QuizResponseSchema,
  apiPaths,
} from '@openquiz/shared'
import { createServerFn } from '@tanstack/react-start'
import { requestJson, requestVoid } from '../lib/api'
import type { ApiResult } from '../lib/api'
import { hostKeyForRequest } from './host-key'

/**
 * Server functions for the REST API. Each one runs on the web Worker, reads or
 * creates the host key cookie and forwards it as a bearer credential, so the
 * browser never sees the secret. Routes load data through these functions.
 */

export const listQuizzes = createServerFn({ method: 'GET' }).handler(async () =>
  requestJson(QuizListResponseSchema, apiPaths.quizzes, { hostKey: hostKeyForRequest() }),
)

export const getQuiz = createServerFn({ method: 'GET' })
  .validator((quizId: string) => quizId)
  .handler(async ({ data: quizId }) =>
    requestJson(QuizResponseSchema, apiPaths.quiz(quizId), { hostKey: hostKeyForRequest() }),
  )

export const createQuiz = createServerFn({ method: 'POST' })
  .validator((input: QuizInput) => input)
  .handler(async ({ data }) =>
    requestJson(QuizResponseSchema, apiPaths.quizzes, {
      method: 'POST',
      body: data,
      hostKey: hostKeyForRequest(),
    }),
  )

export interface UpdateQuizInput {
  readonly quizId: string
  readonly quiz: QuizInput
  /**
   * `updatedAt` of the quiz this edit is based on. When present the API only
   * applies the save if the stored quiz still has that value and returns the
   * typed `quiz_conflict` error otherwise; omit it for an unconditional
   * replace.
   */
  readonly expectedUpdatedAt?: number
}

export const updateQuiz = createServerFn({ method: 'POST' })
  .validator((input: UpdateQuizInput) => input)
  .handler(async ({ data }) => {
    const body: UpdateQuizRequest = {
      ...data.quiz,
      expectedUpdatedAt: data.expectedUpdatedAt,
    }
    return requestJson(QuizResponseSchema, apiPaths.quiz(data.quizId), {
      method: 'PUT',
      body,
      hostKey: hostKeyForRequest(),
    })
  })

export const deleteQuiz = createServerFn({ method: 'POST' })
  .validator((quizId: string) => quizId)
  .handler(async ({ data: quizId }) =>
    requestVoid(apiPaths.quiz(quizId), { method: 'DELETE', hostKey: hostKeyForRequest() }),
  )

export const createGame = createServerFn({ method: 'POST' })
  .validator((quizId: string) => quizId)
  .handler(async ({ data: quizId }) => {
    const body: CreateGameRequest = { quizId }
    return requestJson(GameResponseSchema, apiPaths.games, {
      method: 'POST',
      body,
      hostKey: hostKeyForRequest(),
    })
  })

export const getGame = createServerFn({ method: 'GET' })
  .validator((joinCode: string) => joinCode)
  .handler(async ({ data: joinCode }) => requestJson(GameResponseSchema, apiPaths.game(joinCode)))

export type ListQuizzesResult = ApiResult<typeof QuizListResponseSchema.Type>
export type QuizResult = ApiResult<typeof QuizResponseSchema.Type>
export type GameResult = ApiResult<typeof GameResponseSchema.Type>
export type DeleteQuizResult = ApiResult<null>
