import { Result, Schema } from 'effect'
import type { ErrorCode } from './errors'
import { ErrorCodeSchema } from './errors'
import { JoinCodeSchema, NicknameSchema } from './game'
import { PlayerTokenSchema } from './common'
import { ChoiceIndexSchema } from './quiz'
import { RoomViewSchema } from './views'

/**
 * Realtime protocol. One WebSocket per client; the browser connects to
 * `/rooms/:joinCode/ws` on the web origin (proxied to the room by the web
 * Worker), and the first message tells the room which role the connection has.
 *
 * Server messages are always full views, never deltas. Client messages are
 * small commands.
 */

/** After a typed error frame, this close code means retrying cannot recover the session.
 * The close reason repeats the ErrorCode so it is available even without the frame. */
export const ROOM_TERMINAL_CLOSE_CODE = 4000

// ---------------------------------------------------------------------------
// Client -> server
// ---------------------------------------------------------------------------

/**
 * Joins the room as a player. The phone generates `playerToken` with
 * `generatePlayerToken()` *before* sending and keeps it: the room stores it as
 * the player's token, so resending this message with the same token returns
 * the existing seat even if the first view never arrived (for example when the
 * connection dropped right after the room reserved the nickname).
 */
export const PlayerJoinMessageSchema = Schema.Struct({
  type: Schema.Literal('player.join'),
  nickname: NicknameSchema,
  playerToken: PlayerTokenSchema,
})
export type PlayerJoinMessage = typeof PlayerJoinMessageSchema.Type

/** Reconnects a phone after a reload; the room replies with a fresh view. */
export const PlayerRejoinMessageSchema = Schema.Struct({
  type: Schema.Literal('player.rejoin'),
  playerToken: PlayerTokenSchema,
})
export type PlayerRejoinMessage = typeof PlayerRejoinMessageSchema.Type

export const PlayerAnswerMessageSchema = Schema.Struct({
  type: Schema.Literal('player.answer'),
  /** 0-based quiz index of the question being answered. */
  questionIndex: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  choiceIndex: ChoiceIndexSchema,
})
export type PlayerAnswerMessage = typeof PlayerAnswerMessageSchema.Type

/** The host authenticates with the bearer host key on the upgrade request. */
export const HostJoinMessageSchema = Schema.Struct({
  type: Schema.Literal('host.join'),
})
export type HostJoinMessage = typeof HostJoinMessageSchema.Type

export const HostStartMessageSchema = Schema.Struct({
  type: Schema.Literal('host.start'),
})
export type HostStartMessage = typeof HostStartMessageSchema.Type

/** Moves question -> reveal -> leaderboard -> next question (or final). */
export const HostAdvanceMessageSchema = Schema.Struct({
  type: Schema.Literal('host.advance'),
  /** Advance the round the host actually saw, not a newer phase opened while the frame was in flight. */
  expected: Schema.optionalKey(
    Schema.Struct({
      phase: Schema.Literals(['question', 'reveal', 'leaderboard']),
      questionIndex: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
    }),
  ),
})
export type HostAdvanceMessage = typeof HostAdvanceMessageSchema.Type

/** Ends the game immediately, jumping to the final view. */
export const HostEndMessageSchema = Schema.Struct({
  type: Schema.Literal('host.end'),
})
export type HostEndMessage = typeof HostEndMessageSchema.Type

export const ClientMessageSchema = Schema.Union([
  PlayerJoinMessageSchema,
  PlayerRejoinMessageSchema,
  PlayerAnswerMessageSchema,
  HostJoinMessageSchema,
  HostStartMessageSchema,
  HostAdvanceMessageSchema,
  HostEndMessageSchema,
])
export type ClientMessage = typeof ClientMessageSchema.Type
export type ClientMessageType = ClientMessage['type']

// ---------------------------------------------------------------------------
// Server -> client
// ---------------------------------------------------------------------------

export const ServerViewMessageSchema = Schema.Struct({
  type: Schema.Literal('view'),
  joinCode: JoinCodeSchema,
  view: RoomViewSchema,
})
export type ServerViewMessage = typeof ServerViewMessageSchema.Type

export const ServerErrorMessageSchema = Schema.Struct({
  type: Schema.Literal('error'),
  code: ErrorCodeSchema,
  message: Schema.String,
})
export type ServerErrorMessage = typeof ServerErrorMessageSchema.Type

export const ServerMessageSchema = Schema.Union([ServerViewMessageSchema, ServerErrorMessageSchema])
export type ServerMessage = typeof ServerMessageSchema.Type

// ---------------------------------------------------------------------------
// Helpers used by both the room and the browser client
// ---------------------------------------------------------------------------

export type DecodeMessageResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string }

export function decodeClientMessage(input: unknown): DecodeMessageResult<ClientMessage> {
  const result = Schema.decodeUnknownResult(ClientMessageSchema)(input)
  return Result.isSuccess(result)
    ? { ok: true, value: result.success }
    : { ok: false, message: result.failure.message }
}

export function decodeServerMessage(input: unknown): DecodeMessageResult<ServerMessage> {
  const result = Schema.decodeUnknownResult(ServerMessageSchema)(input)
  return Result.isSuccess(result)
    ? { ok: true, value: result.success }
    : { ok: false, message: result.failure.message }
}

function parseJson(text: string): DecodeMessageResult<unknown> {
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false, message: 'message is not valid JSON' }
  }
}

/** Parses a raw WebSocket text frame into a typed client message. */
export function parseClientMessage(text: string): DecodeMessageResult<ClientMessage> {
  const parsed = parseJson(text)
  return parsed.ok ? decodeClientMessage(parsed.value) : parsed
}

/** Parses a raw WebSocket text frame into a typed server message. */
export function parseServerMessage(text: string): DecodeMessageResult<ServerMessage> {
  const parsed = parseJson(text)
  return parsed.ok ? decodeServerMessage(parsed.value) : parsed
}

export function encodeServerMessage(message: ServerMessage): string {
  return JSON.stringify(message)
}

export function encodeClientMessage(message: ClientMessage): string {
  return JSON.stringify(message)
}

export function serverErrorMessage(code: ErrorCode, message: string): ServerErrorMessage {
  return { type: 'error', code, message }
}
