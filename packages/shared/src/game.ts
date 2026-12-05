import { Schema } from 'effect'
import type { ErrorCode } from './errors'
import { ErrorCodeSchema } from './errors'
import { PlayerIdSchema } from './common'
import { JOIN_CODE_REGEX, NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from './limits'
import { QuizSchema, QuizTitleSchema } from './quiz'

/** Six digits, leading zeros allowed. */
export const JoinCodeSchema = Schema.String.pipe(Schema.check(Schema.isPattern(JOIN_CODE_REGEX)))
export type JoinCode = typeof JoinCodeSchema.Type

/**
 * Nicknames are unique per room, compared with `normalizeNickname` (trimmed,
 * NFKC, case-folded). Surrounding whitespace is rejected so the comparison is
 * unambiguous.
 */
function hasNoControlCharacters(value: string): boolean {
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0
    if (codePoint <= 0x1f || codePoint === 0x7f) {
      return false
    }
  }
  return true
}

export const NicknameSchema = Schema.String.pipe(
  Schema.check(
    Schema.isBetweenLength(NICKNAME_MIN_LENGTH, NICKNAME_MAX_LENGTH),
    Schema.makeFilter<string>((value) =>
      value === value.trim() ? undefined : 'must not start or end with whitespace',
    ),
    Schema.makeFilter<string>((value) =>
      hasNoControlCharacters(value) ? undefined : 'must not contain control characters',
    ),
  ),
)
export type Nickname = typeof NicknameSchema.Type

/** Who is in the room, without scores. */
export const RosterEntrySchema = Schema.Struct({
  playerId: PlayerIdSchema,
  nickname: NicknameSchema,
})
export type RosterEntry = typeof RosterEntrySchema.Type

/** A row of the leaderboard. `rank` is 1-based and ties share a rank. */
export const LeaderboardEntrySchema = Schema.Struct({
  playerId: PlayerIdSchema,
  nickname: NicknameSchema,
  score: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  rank: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
})
export type LeaderboardEntry = typeof LeaderboardEntrySchema.Type

/** The game's lifecycle. The host advances; the room never jumps backwards. */
export const GamePhaseSchema = Schema.Literals([
  'lobby',
  'question',
  'reveal',
  'leaderboard',
  'final',
])
export type GamePhase = typeof GamePhaseSchema.Type

/**
 * Public status of a room, used by `POST /games`, `GET /games/:code` and by
 * the API when it needs to know whether a code is free.
 */
export const GameStatusSchema = Schema.Struct({
  joinCode: JoinCodeSchema,
  phase: GamePhaseSchema,
  quizTitle: QuizTitleSchema,
  questionCount: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  playerCount: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  maxPlayers: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
  canJoin: Schema.Boolean,
  /** Present when `canJoin` is false. */
  joinBlockedReason: Schema.optionalKey(ErrorCodeSchema),
})
export type GameStatus = typeof GameStatusSchema.Type

/**
 * Snapshot handed to a game room when a host creates a game. The room keeps
 * its own copy so later quiz edits cannot affect a running game.
 */
export const RoomInitRequestSchema = Schema.Struct({
  joinCode: JoinCodeSchema,
  /** `sha256(hostKey)` in lowercase hex; the room never sees the raw key. */
  hostKeyHash: Schema.String.pipe(Schema.check(Schema.isMinLength(64))),
  quiz: QuizSchema,
})
export type RoomInitRequest = typeof RoomInitRequestSchema.Type

export const RoomInitFailureCodeSchema = Schema.Literals(['game_already_live', 'invalid_request'])
export type RoomInitFailureCode = typeof RoomInitFailureCodeSchema.Type

/** Result of initialising a room. The API retries on `game_already_live`. */
export const RoomInitResultSchema = Schema.Union([
  Schema.Struct({ ok: Schema.Literal(true) }),
  Schema.Struct({ ok: Schema.Literal(false), code: RoomInitFailureCodeSchema }),
])
export type RoomInitResult = typeof RoomInitResultSchema.Type

/** Why a room cannot be joined right now, if it cannot. */
export function joinBlockedReason(status: {
  phase: GamePhase
  playerCount: number
  maxPlayers: number
}): ErrorCode | undefined {
  if (status.phase === 'final') {
    return 'game_finished'
  }
  if (status.phase !== 'lobby') {
    return 'game_not_joinable'
  }
  if (status.playerCount >= status.maxPlayers) {
    return 'room_full'
  }
  return undefined
}
