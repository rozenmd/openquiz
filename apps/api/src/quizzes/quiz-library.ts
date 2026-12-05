import type { Quiz, QuizInput, QuizSummary } from '@openquiz/shared'
import { DurableObject } from 'cloudflare:workers'
import type { ApiEnv } from '../env'
import { rpcError, rpcOk } from '../services/rpc'
import type { RpcResult } from '../services/rpc'

/**
 * One `QuizLibrary` Durable Object per host. Its id comes from
 * `idFromName(sha256(hostKey))`, so the object is already scoped to a host and
 * its methods never receive the key. This is the DO that worker D fills in.
 *
 * Storage: SQLite via `this.ctx.storage.sql` (no D1, no external database).
 * Methods return `RpcResult` so typed error codes survive the RPC boundary.
 */
export class QuizLibrary extends DurableObject<ApiEnv> {
  async listQuizzes(): Promise<RpcResult<Array<QuizSummary>>> {
    // Placeholder: worker D replaces this with a query over the quiz table.
    return rpcOk([])
  }

  createQuiz(_input: QuizInput): Promise<RpcResult<Quiz>> {
    return Promise.resolve(
      rpcError('not_implemented', 'quiz creation belongs to the quiz storage worker'),
    )
  }

  getQuiz(_quizId: string): Promise<RpcResult<Quiz | null>> {
    return Promise.resolve(
      rpcError('not_implemented', 'quiz reads belong to the quiz storage worker'),
    )
  }

  updateQuiz(_quizId: string, _input: QuizInput): Promise<RpcResult<Quiz | null>> {
    return Promise.resolve(
      rpcError('not_implemented', 'quiz updates belong to the quiz storage worker'),
    )
  }

  deleteQuiz(_quizId: string): Promise<RpcResult<boolean>> {
    return Promise.resolve(
      rpcError('not_implemented', 'quiz deletion belongs to the quiz storage worker'),
    )
  }
}
