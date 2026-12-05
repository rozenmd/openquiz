import { Schema } from 'effect'

/** Any timestamp on the wire is epoch milliseconds in UTC. */
export const TimestampSchema = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))
export type Timestamp = typeof TimestampSchema.Type

/** Opaque, non-empty identifier. */
export const IdSchema = Schema.String.pipe(Schema.check(Schema.isMinLength(1)))
export type Id = typeof IdSchema.Type

export const QuizIdSchema = IdSchema
export type QuizId = typeof QuizIdSchema.Type

export const QuestionIdSchema = IdSchema
export type QuestionId = typeof QuestionIdSchema.Type

export const PlayerIdSchema = IdSchema
export type PlayerId = typeof PlayerIdSchema.Type

/** Opaque secret the room hands to a player so a reloaded phone can rejoin. */
export const PlayerTokenSchema = IdSchema.pipe(Schema.check(Schema.isMinLength(16)))
export type PlayerToken = typeof PlayerTokenSchema.Type
