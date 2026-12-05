import type { Quiz, QuizInput, QuizQuestion, QuizSummary } from '@openquiz/shared'
import {
  MAX_QUIZZES_PER_HOST,
  QuizInputSchema,
  TimestampSchema,
  toQuizQuestions,
} from '@openquiz/shared'
import { DurableObject } from 'cloudflare:workers'
import { Result, Schema } from 'effect'
import type { ApiEnv } from '../env'
import { rpcError, rpcOk } from '../services/rpc'
import type { RpcResult } from '../services/rpc'

/**
 * One `QuizLibrary` Durable Object per host. Its id comes from
 * `idFromName(sha256(hostKey))`, so the object is already scoped to a host and
 * its methods never receive the key; one host's object cannot see another
 * host's rows even if an id is guessed.
 *
 * Storage: SQLite via `this.ctx.storage.sql` (no D1, no external database).
 * The schema lives in `MIGRATIONS` and is applied in the constructor behind
 * `blockConcurrencyWhile`, tracking the applied version in the
 * `schema_migration` table. Adding a migration means appending a function,
 * never rewriting an old one, so existing libraries upgrade in place.
 *
 * Methods return `RpcResult` so typed error codes survive the RPC boundary.
 */
export class QuizLibrary extends DurableObject<ApiEnv> {
  constructor(ctx: DurableObjectState, env: ApiEnv) {
    super(ctx, env)
    void ctx.blockConcurrencyWhile(async () => {
      migrate(ctx)
    })
  }

  async listQuizzes(): Promise<RpcResult<Array<QuizSummary>>> {
    const rows = this.ctx.storage.sql
      .exec<QuizSummaryRow>(
        `SELECT q.id, q.title, q.updated_at,
           (SELECT COUNT(*) FROM question AS qu WHERE qu.quiz_id = q.id) AS question_count
         FROM quiz AS q
         ORDER BY q.updated_at DESC, q.id ASC`,
      )
      .toArray()

    return rpcOk(
      rows.map((row) => ({
        id: row.id,
        title: row.title,
        questionCount: row.question_count,
        updatedAt: row.updated_at,
      })),
    )
  }

  async createQuiz(input: QuizInput): Promise<RpcResult<Quiz>> {
    const decoded = decodeQuizInput(input)
    if (!decoded.ok) {
      return decoded
    }

    if (this.quizCount() >= MAX_QUIZZES_PER_HOST) {
      return rpcError(
        'invalid_request',
        `a host can have at most ${MAX_QUIZZES_PER_HOST} quizzes; delete one before creating another`,
      )
    }

    const timestamp = this.nextTimestamp()
    const quiz: Quiz = {
      id: crypto.randomUUID(),
      title: decoded.value.title,
      questions: toQuizQuestions(decoded.value, makeQuestionId),
      createdAt: timestamp,
      updatedAt: timestamp,
    }

    this.ctx.storage.transactionSync(() => {
      this.insertQuiz(quiz)
    })

    return rpcOk(quiz)
  }

  async getQuiz(quizId: string): Promise<RpcResult<Quiz | null>> {
    return rpcOk(this.readQuiz(quizId))
  }

  async updateQuiz(
    quizId: string,
    input: QuizInput,
    expectedUpdatedAt?: number,
  ): Promise<RpcResult<Quiz | null>> {
    const decoded = decodeQuizInput(input)
    if (!decoded.ok) {
      return decoded
    }
    if (expectedUpdatedAt !== undefined && !Schema.is(TimestampSchema)(expectedUpdatedAt)) {
      return rpcError(
        'invalid_request',
        'expectedUpdatedAt must be a non-negative safe integer timestamp',
      )
    }

    // The precondition check and the write share one transaction, so a save
    // that read an older `updatedAt` cannot slip in between them. `updatedAt`
    // is strictly increasing per library (`nextTimestamp`), so two conditional
    // saves from the same base cannot both match.
    const outcome = this.ctx.storage.transactionSync((): UpdateOutcome => {
      const existing = this.readQuiz(quizId)
      if (existing === null) {
        return { kind: 'missing' }
      }
      if (expectedUpdatedAt !== undefined && existing.updatedAt !== expectedUpdatedAt) {
        return { kind: 'conflict' }
      }

      // `PUT` replaces the whole quiz: question ids are reassigned, the quiz id
      // and its creation time stay stable, and only `updatedAt` moves.
      const quiz: Quiz = {
        id: existing.id,
        title: decoded.value.title,
        questions: toQuizQuestions(decoded.value, makeQuestionId),
        createdAt: existing.createdAt,
        updatedAt: this.nextTimestamp(),
      }

      this.deleteQuizRows(quizId)
      this.ctx.storage.sql
        .exec(
          'UPDATE quiz SET title = ?, updated_at = ? WHERE id = ?',
          quiz.title,
          quiz.updatedAt,
          quiz.id,
        )
        .toArray()
      this.insertQuestions(quiz)
      return { kind: 'updated', quiz }
    })

    if (outcome.kind === 'conflict') {
      return rpcError(
        'quiz_conflict',
        'the quiz changed since you loaded it; reload it and apply your changes again',
      )
    }
    return rpcOk(outcome.kind === 'updated' ? outcome.quiz : null)
  }

  async deleteQuiz(quizId: string): Promise<RpcResult<boolean>> {
    if (!this.quizExists(quizId)) {
      return rpcOk(false)
    }

    this.ctx.storage.transactionSync(() => {
      this.deleteQuizRows(quizId)
      this.ctx.storage.sql.exec('DELETE FROM quiz WHERE id = ?', quizId).toArray()
    })

    return rpcOk(true)
  }

  // -------------------------------------------------------------------------
  // Storage helpers (all synchronous; every mutation runs in a transaction)
  // -------------------------------------------------------------------------

  private quizCount(): number {
    const rows = this.ctx.storage.sql
      .exec<{ count: number }>('SELECT COUNT(*) AS count FROM quiz')
      .toArray()
    return rows[0]?.count ?? 0
  }

  private quizExists(quizId: string): boolean {
    return (
      this.ctx.storage.sql
        .exec<{ id: string }>('SELECT id FROM quiz WHERE id = ?', quizId)
        .toArray()[0] !== undefined
    )
  }

  /**
   * Timestamps are strictly increasing per library (not just wall-clock), so
   * "most recently updated" is deterministic even when two writes land in the
   * same millisecond.
   */
  private nextTimestamp(): number {
    const rows = this.ctx.storage.sql
      .exec<{ latest: number | null }>('SELECT MAX(updated_at) AS latest FROM quiz')
      .toArray()
    const latest = rows[0]?.latest ?? null
    return latest === null ? Date.now() : Math.max(Date.now(), latest + 1)
  }

  private insertQuiz(quiz: Quiz): void {
    this.ctx.storage.sql
      .exec(
        'INSERT INTO quiz (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)',
        quiz.id,
        quiz.title,
        quiz.createdAt,
        quiz.updatedAt,
      )
      .toArray()
    this.insertQuestions(quiz)
  }

  private insertQuestions(quiz: Quiz): void {
    quiz.questions.forEach((question, position) => {
      this.ctx.storage.sql
        .exec(
          `INSERT INTO question
             (quiz_id, position, id, text, correct_choice_index, time_limit_seconds)
           VALUES (?, ?, ?, ?, ?, ?)`,
          quiz.id,
          position,
          question.id,
          question.text,
          question.correctChoiceIndex,
          question.timeLimitSeconds,
        )
        .toArray()

      for (const choice of question.choices) {
        this.ctx.storage.sql
          .exec(
            'INSERT INTO choice (quiz_id, question_position, position, text) VALUES (?, ?, ?, ?)',
            quiz.id,
            position,
            choice.index,
            choice.text,
          )
          .toArray()
      }
    })
  }

  private deleteQuizRows(quizId: string): void {
    this.ctx.storage.sql.exec('DELETE FROM choice WHERE quiz_id = ?', quizId).toArray()
    this.ctx.storage.sql.exec('DELETE FROM question WHERE quiz_id = ?', quizId).toArray()
  }

  private readQuiz(quizId: string): Quiz | null {
    const quizRows = this.ctx.storage.sql
      .exec<QuizRow>('SELECT id, title, created_at, updated_at FROM quiz WHERE id = ?', quizId)
      .toArray()
    const quiz = quizRows[0]
    if (quiz === undefined) {
      return null
    }

    const questionRows = this.ctx.storage.sql
      .exec<QuestionRow>(
        `SELECT position, id, text, correct_choice_index, time_limit_seconds
         FROM question WHERE quiz_id = ? ORDER BY position ASC`,
        quizId,
      )
      .toArray()

    const choiceRows = this.ctx.storage.sql
      .exec<ChoiceRow>(
        `SELECT question_position, position, text
         FROM choice WHERE quiz_id = ? ORDER BY question_position ASC, position ASC`,
        quizId,
      )
      .toArray()

    const choicesByQuestion = new Map<number, Array<{ index: number; text: string }>>()
    for (const choice of choiceRows) {
      const choices = choicesByQuestion.get(choice.question_position) ?? []
      choices.push({ index: choice.position, text: choice.text })
      choicesByQuestion.set(choice.question_position, choices)
    }

    const questions: Array<QuizQuestion> = questionRows.map((row) => ({
      id: row.id,
      text: row.text,
      choices: choicesByQuestion.get(row.position) ?? [],
      correctChoiceIndex: row.correct_choice_index,
      timeLimitSeconds: row.time_limit_seconds,
    }))

    // Rows are only ever written after `QuizInputSchema` validation, so the
    // stored shape is trusted here. An empty question list is still returned:
    // `POST /games` rejects it as unplayable instead of hiding the problem.
    return {
      id: quiz.id,
      title: quiz.title,
      questions,
      createdAt: quiz.created_at,
      updatedAt: quiz.updated_at,
    }
  }
}

// ---------------------------------------------------------------------------
// Schema and migrations
// ---------------------------------------------------------------------------

type QuizRow = {
  id: string
  title: string
  created_at: number
  updated_at: number
}

type QuizSummaryRow = {
  id: string
  title: string
  updated_at: number
  question_count: number
}

type QuestionRow = {
  position: number
  id: string
  text: string
  correct_choice_index: number
  time_limit_seconds: number
}

type ChoiceRow = {
  question_position: number
  position: number
  text: string
}

type UpdateOutcome =
  | { readonly kind: 'missing' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'updated'; readonly quiz: Quiz }

type Migration = (sql: SqlStorage) => void

/**
 * Append-only schema history. The `schema_migration` table records how many
 * migrations have run, so an existing library only applies the new ones.
 */
const MIGRATIONS: ReadonlyArray<Migration> = [
  (sql) => {
    sql
      .exec(
        `CREATE TABLE quiz (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      )
      .toArray()
    sql
      .exec(
        `CREATE TABLE question (
          quiz_id TEXT NOT NULL,
          position INTEGER NOT NULL,
          id TEXT NOT NULL,
          text TEXT NOT NULL,
          correct_choice_index INTEGER NOT NULL,
          time_limit_seconds INTEGER NOT NULL,
          PRIMARY KEY (quiz_id, position),
          UNIQUE (quiz_id, id)
        )`,
      )
      .toArray()
    sql
      .exec(
        `CREATE TABLE choice (
          quiz_id TEXT NOT NULL,
          question_position INTEGER NOT NULL,
          position INTEGER NOT NULL,
          text TEXT NOT NULL,
          PRIMARY KEY (quiz_id, question_position, position)
        )`,
      )
      .toArray()
    sql.exec('CREATE INDEX quiz_updated_at ON quiz (updated_at DESC, id ASC)').toArray()
  },
]

function migrate(ctx: DurableObjectState): void {
  const sql = ctx.storage.sql
  // Durable Object SQLite rejects writes to `PRAGMA user_version`
  // (`SQLITE_AUTH`), so the applied migrations are tracked in a table.
  sql
    .exec(
      `CREATE TABLE IF NOT EXISTS schema_migration (
        version INTEGER PRIMARY KEY,
        applied_at INTEGER NOT NULL
      )`,
    )
    .toArray()
  const versionRows = sql
    .exec<{ version: number | null }>('SELECT MAX(version) AS version FROM schema_migration')
    .toArray()
  const current = versionRows[0]?.version ?? 0

  if (current >= MIGRATIONS.length) {
    return
  }

  ctx.storage.transactionSync(() => {
    for (let version = current; version < MIGRATIONS.length; version += 1) {
      const migration = MIGRATIONS[version]
      if (migration === undefined) {
        throw new Error(`missing quiz library migration ${String(version)}`)
      }
      migration(sql)
      sql
        .exec(
          'INSERT INTO schema_migration (version, applied_at) VALUES (?, ?)',
          version + 1,
          Date.now(),
        )
        .toArray()
    }
  })
}

// ---------------------------------------------------------------------------
// Module helpers
// ---------------------------------------------------------------------------

function decodeQuizInput(input: QuizInput): RpcResult<QuizInput> {
  const decoded = Schema.decodeUnknownResult(QuizInputSchema)(input)
  return Result.isSuccess(decoded)
    ? rpcOk(decoded.success)
    : rpcError('invalid_request', decoded.failure.message)
}

function makeQuestionId(): string {
  return crypto.randomUUID()
}
