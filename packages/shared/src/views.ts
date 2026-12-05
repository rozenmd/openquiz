import { Schema } from 'effect'
import { PlayerIdSchema, PlayerTokenSchema, TimestampSchema } from './common'
import type { GamePhase } from './game'
import {
  GamePhaseSchema,
  JoinCodeSchema,
  LeaderboardEntrySchema,
  NicknameSchema,
  RosterEntrySchema,
} from './game'
import { ChoiceIndexSchema, ChoiceSchema, TimeLimitSecondsSchema } from './quiz'

/**
 * A question as rendered by the room. It deliberately has no answer key: the
 * correct choice only appears in reveal views.
 */
export const QuestionViewSchema = Schema.Struct({
  /** 0-based index into the quiz. */
  index: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  /** 1-based question number shown to players. */
  number: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
  text: Schema.String,
  choices: Schema.Array(ChoiceSchema),
  timeLimitSeconds: TimeLimitSecondsSchema,
})
export type QuestionView = typeof QuestionViewSchema.Type

const nonNegativeInt = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))

/** Fields every view carries, whichever role receives it. */
const roomFields = {
  joinCode: JoinCodeSchema,
  /** Server clock when the view was produced; lets clients correct skew. */
  serverTime: TimestampSchema,
  phase: GamePhaseSchema,
}

const quizFields = {
  quizTitle: Schema.String,
  questionCount: nonNegativeInt,
}

/** Identity and private state that only the player themself receives. */
const playerFields = {
  playerId: PlayerIdSchema,
  nickname: NicknameSchema,
  /** Present in every player view so a reload can rejoin with it. */
  playerToken: PlayerTokenSchema,
  score: nonNegativeInt,
}

const choiceCounts = Schema.Array(nonNegativeInt)

// ---------------------------------------------------------------------------
// Host views (the big screen)
// ---------------------------------------------------------------------------

export const HostLobbyViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  role: Schema.Literal('host'),
  phase: Schema.Literal('lobby'),
  players: Schema.Array(RosterEntrySchema),
  maxPlayers: nonNegativeInt,
})
export type HostLobbyView = typeof HostLobbyViewSchema.Type

export const HostQuestionViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  role: Schema.Literal('host'),
  phase: Schema.Literal('question'),
  question: QuestionViewSchema,
  /** Absolute epoch ms at which the question closes. */
  endsAt: TimestampSchema,
  answeredCount: nonNegativeInt,
  playerCount: nonNegativeInt,
})
export type HostQuestionView = typeof HostQuestionViewSchema.Type

export const HostRevealViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  role: Schema.Literal('host'),
  phase: Schema.Literal('reveal'),
  question: QuestionViewSchema,
  correctChoiceIndex: ChoiceIndexSchema,
  choiceCounts,
  answeredCount: nonNegativeInt,
  playerCount: nonNegativeInt,
  leaderboard: Schema.Array(LeaderboardEntrySchema),
})
export type HostRevealView = typeof HostRevealViewSchema.Type

export const HostLeaderboardViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  role: Schema.Literal('host'),
  phase: Schema.Literal('leaderboard'),
  questionNumber: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
  isLastQuestion: Schema.Boolean,
  leaderboard: Schema.Array(LeaderboardEntrySchema),
})
export type HostLeaderboardView = typeof HostLeaderboardViewSchema.Type

export const HostFinalViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  role: Schema.Literal('host'),
  phase: Schema.Literal('final'),
  playerCount: nonNegativeInt,
  leaderboard: Schema.Array(LeaderboardEntrySchema),
})
export type HostFinalView = typeof HostFinalViewSchema.Type

export const HostViewSchema = Schema.Union([
  HostLobbyViewSchema,
  HostQuestionViewSchema,
  HostRevealViewSchema,
  HostLeaderboardViewSchema,
  HostFinalViewSchema,
])
export type HostView = typeof HostViewSchema.Type

// ---------------------------------------------------------------------------
// Player views (phones)
// ---------------------------------------------------------------------------

export const PlayerLobbyViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  ...playerFields,
  role: Schema.Literal('player'),
  phase: Schema.Literal('lobby'),
  players: Schema.Array(RosterEntrySchema),
  maxPlayers: nonNegativeInt,
})
export type PlayerLobbyView = typeof PlayerLobbyViewSchema.Type

export const PlayerQuestionViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  ...playerFields,
  role: Schema.Literal('player'),
  phase: Schema.Literal('question'),
  question: QuestionViewSchema,
  endsAt: TimestampSchema,
  answered: Schema.Boolean,
  /** The choice this player picked, or null while unanswered. */
  chosenChoiceIndex: Schema.NullOr(ChoiceIndexSchema),
})
export type PlayerQuestionView = typeof PlayerQuestionViewSchema.Type

export const PlayerRevealViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  ...playerFields,
  role: Schema.Literal('player'),
  phase: Schema.Literal('reveal'),
  question: QuestionViewSchema,
  correctChoiceIndex: ChoiceIndexSchema,
  chosenChoiceIndex: Schema.NullOr(ChoiceIndexSchema),
  wasCorrect: Schema.Boolean,
  pointsAwarded: nonNegativeInt,
  choiceCounts,
  leaderboard: Schema.Array(LeaderboardEntrySchema),
  rank: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
})
export type PlayerRevealView = typeof PlayerRevealViewSchema.Type

export const PlayerLeaderboardViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  ...playerFields,
  role: Schema.Literal('player'),
  phase: Schema.Literal('leaderboard'),
  questionNumber: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
  isLastQuestion: Schema.Boolean,
  rank: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
  leaderboard: Schema.Array(LeaderboardEntrySchema),
})
export type PlayerLeaderboardView = typeof PlayerLeaderboardViewSchema.Type

export const PlayerFinalViewSchema = Schema.Struct({
  ...roomFields,
  ...quizFields,
  ...playerFields,
  role: Schema.Literal('player'),
  phase: Schema.Literal('final'),
  playerCount: nonNegativeInt,
  rank: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1))),
  leaderboard: Schema.Array(LeaderboardEntrySchema),
})
export type PlayerFinalView = typeof PlayerFinalViewSchema.Type

export const PlayerViewSchema = Schema.Union([
  PlayerLobbyViewSchema,
  PlayerQuestionViewSchema,
  PlayerRevealViewSchema,
  PlayerLeaderboardViewSchema,
  PlayerFinalViewSchema,
])
export type PlayerView = typeof PlayerViewSchema.Type

/** Every view a room can push over a WebSocket. */
export const RoomViewSchema = Schema.Union([HostViewSchema, PlayerViewSchema])
export type RoomView = typeof RoomViewSchema.Type

export type ViewRole = RoomView['role']

const viewPhases: ReadonlyArray<GamePhase> = ['lobby', 'question', 'reveal', 'leaderboard', 'final']

/** Exhaustive phase list, handy for UI switches and tests. */
export function isGamePhase(value: string): value is GamePhase {
  return (viewPhases as ReadonlyArray<string>).includes(value)
}
