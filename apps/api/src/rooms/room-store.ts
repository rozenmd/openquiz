import type { GamePhase, Quiz, RoomInitRequest } from '@openquiz/shared'
import { QuizSchema, ROOM_RETENTION_MS } from '@openquiz/shared'
import { Schema } from 'effect'
import type { PlayerRecord, RoomSnapshot } from './types'

/** Synchronous SQLite operations: validation and each mutation run without yielding to another event. */
export class RoomStore {
  private readonly storage: DurableObjectStorage
  private initialized: boolean
  // Immutable for a game's lifetime. SQLite remains the source of truth on wake.
  private quiz: Quiz | null = null

  constructor(storage: DurableObjectStorage) {
    this.storage = storage
    this.initialized =
      storage.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'room'").toArray().length !== 0
    if (this.initialized) {
      this.createRoundTables()
    }
  }

  private createRoundTables(): void {
    // Separate tables let existing lobby-only rooms start their first question
    // without changing or replacing their roster or quiz snapshot. `expiry` is
    // also separate so a room stored before it existed simply has no row.
    this.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS progress (
        id INTEGER PRIMARY KEY CHECK (id = 1), question_index INTEGER NOT NULL, deadline INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS answers (
        question_index INTEGER NOT NULL, player_id TEXT NOT NULL, choice_index INTEGER NOT NULL,
        points INTEGER NOT NULL, PRIMARY KEY (question_index, player_id)
      );
      CREATE TABLE IF NOT EXISTS expiry (
        id INTEGER PRIMARY KEY CHECK (id = 1), expires_at INTEGER NOT NULL
      );
    `)
  }

  init(request: RoomInitRequest): boolean {
    if (this.read() !== null) {
      return false
    }
    this.storage.transactionSync(() => {
      this.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room (
          id INTEGER PRIMARY KEY CHECK (id = 1), join_code TEXT NOT NULL, host_key_hash TEXT NOT NULL,
          quiz TEXT NOT NULL, phase TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS players (
          id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL,
          nickname_key TEXT NOT NULL UNIQUE, score INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL
        );
      `)
      this.createRoundTables()
      this.storage.sql.exec(
        "INSERT INTO room (id, join_code, host_key_hash, quiz, phase) VALUES (1, ?, ?, ?, 'lobby')",
        request.joinCode,
        request.hostKeyHash,
        JSON.stringify(request.quiz),
      )
    })
    this.initialized = true
    this.quiz = request.quiz
    return true
  }

  read(): RoomSnapshot | null {
    if (!this.initialized) {
      return null
    }
    const [row] = this.storage.sql
      .exec<{
        joinCode: string
        hostKeyHash: string
        phase: GamePhase
        questionIndex: number
        deadline: number
        expiresAt: number
      }>(`SELECT room.join_code AS joinCode, room.host_key_hash AS hostKeyHash, room.phase,
               COALESCE(progress.question_index, 0) AS questionIndex,
               COALESCE(progress.deadline, 0) AS deadline,
               COALESCE(expiry.expires_at, 0) AS expiresAt
        FROM room LEFT JOIN progress USING (id) LEFT JOIN expiry USING (id) WHERE room.id = 1`)
      .toArray()
    if (row === undefined) {
      return null
    }
    if (this.quiz === null) {
      const { quiz } = this.storage.sql
        .exec<{ quiz: string }>('SELECT quiz FROM room WHERE id = 1')
        .one()
      this.quiz = Schema.decodeUnknownSync(QuizSchema)(JSON.parse(quiz) as unknown)
    }
    // A room stored before the expiry table existed has no row yet.
    return { ...row, expiresAt: row.expiresAt === 0 ? null : row.expiresAt, quiz: this.quiz }
  }

  /** Records host or player activity and returns the new absolute expiry. */
  touch(now: number): number {
    const expiresAt = now + ROOM_RETENTION_MS
    this.storage.sql.exec('INSERT OR REPLACE INTO expiry (id, expires_at) VALUES (1, ?)', expiresAt)
    return expiresAt
  }

  async erase(): Promise<void> {
    await this.storage.deleteAll()
    this.initialized = false
    this.quiz = null
  }

  playerCount(): number {
    return this.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM players').one().n
  }

  playerByToken(token: string): string | undefined {
    return this.storage.sql
      .exec<{ id: string }>('SELECT id FROM players WHERE token = ?', token)
      .toArray()[0]?.id
  }

  reservePlayer(nickname: string, nicknameKey: string, token: string, now: number): string | null {
    const id = crypto.randomUUID()
    const inserted = this.storage.sql.exec(
      `INSERT INTO players (id, token, nickname, nickname_key, joined_at)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(nickname_key) DO NOTHING`,
      id,
      token,
      nickname,
      nicknameKey,
      now,
    )
    return inserted.rowsWritten === 0 ? null : id
  }

  players(questionIndex: number): Array<PlayerRecord> {
    return this.storage.sql
      .exec<PlayerRecord>(
        `
      SELECT p.id, p.token, p.nickname, p.score, RANK() OVER (ORDER BY p.score DESC) AS rank,
             a.choice_index AS chosenChoiceIndex, COALESCE(a.points, 0) AS pointsAwarded
      FROM players p LEFT JOIN answers a ON a.player_id = p.id AND a.question_index = ?
      ORDER BY p.score DESC, p.nickname_key`,
        questionIndex,
      )
      .toArray()
  }

  answer(questionIndex: number, playerId: string, choiceIndex: number, points: number): boolean {
    return (
      this.storage.sql.exec(
        `INSERT INTO answers (question_index, player_id, choice_index, points)
      VALUES (?, ?, ?, ?) ON CONFLICT(question_index, player_id) DO NOTHING`,
        questionIndex,
        playerId,
        choiceIndex,
        points,
      ).rowsWritten !== 0
    )
  }

  setPhase(
    previous: RoomSnapshot,
    phase: GamePhase,
    questionIndex: number,
    deadline: number,
  ): RoomSnapshot {
    this.storage.transactionSync(() => {
      if (previous.phase === 'question') {
        // Publish points exactly once, when leaving the question. Until then
        // even the answerer's own score cannot disclose whether it was right.
        this.storage.sql.exec(
          `UPDATE players SET score = score + a.points FROM answers a
          WHERE players.id = a.player_id AND a.question_index = ?`,
          previous.questionIndex,
        )
      }
      this.storage.sql.exec('UPDATE room SET phase = ? WHERE id = 1', phase)
      this.storage.sql.exec(
        'INSERT OR REPLACE INTO progress (id, question_index, deadline) VALUES (1, ?, ?)',
        questionIndex,
        deadline,
      )
    })
    return { ...previous, phase, questionIndex, deadline }
  }
}
