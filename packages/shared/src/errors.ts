import { Schema } from 'effect'

/**
 * Every error code that can cross the network. REST error bodies use
 * `{ error: code, message }` (see `ApiErrorSchema`); realtime errors use
 * `{ type: 'error', code, message }` (see `ServerErrorMessageSchema`).
 */
export const ErrorCodeSchema = Schema.Literals([
  /** The request body or realtime message did not match its schema. */
  'invalid_request',
  /** A realtime frame was not a valid client message. */
  'invalid_message',
  /** The bearer host key is missing or not valid for this resource. */
  'unauthorized',
  /** The resource exists but is not owned by the caller. */
  'forbidden',
  /** No quiz, game room or player matches. */
  'not_found',
  'quiz_not_found',
  /** The quiz changed after the caller loaded it; reload and retry. */
  'quiz_conflict',
  'game_not_found',
  'player_unknown',
  /** The join code is already taken by a live room. */
  'join_code_taken',
  /** The room has been initialised already and cannot accept a new quiz. */
  'game_already_live',
  /** The game has reached its final phase or was ended by the host. */
  'game_finished',
  /** The room is not accepting new players (started, full, or finished). */
  'game_not_joinable',
  /** Another player in the room already uses this nickname. */
  'nickname_taken',
  /** Nickname outside the shared limits. */
  'nickname_invalid',
  /** The room already has `MAX_PLAYERS_PER_ROOM` players. */
  'room_full',
  /** The action is not valid in the room's current phase. */
  'wrong_phase',
  /** The answer names a different question than the room is showing. */
  'wrong_question',
  /** This player already answered the current question. */
  'answer_already_submitted',
  /** The answer window for the current question has closed. */
  'question_closed',
  /** A route or room action that a later worker still has to implement. */
  'not_implemented',
  /** Unexpected server failure. */
  'internal',
])

export type ErrorCode = typeof ErrorCodeSchema.Type

/** Error body returned by every non-2xx REST response. */
export const ApiErrorSchema = Schema.Struct({
  error: ErrorCodeSchema,
  message: Schema.String,
})

export type ApiError = typeof ApiErrorSchema.Type
