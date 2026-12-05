/**
 * Product limits shared by the API, the Durable Objects and the web app.
 *
 * Everything that appears in a wire contract is defined here once so that the
 * editor (which validates locally for fast feedback) and the server (which is
 * authoritative) cannot disagree.
 */

/** Quiz title length, in characters after trimming. */
export const QUIZ_TITLE_MIN_LENGTH = 1
export const QUIZ_TITLE_MAX_LENGTH = 100

/** Question text length, in characters after trimming. */
export const QUESTION_TEXT_MIN_LENGTH = 1
export const QUESTION_TEXT_MAX_LENGTH = 300

/** Choice text length, in characters after trimming. */
export const CHOICE_TEXT_MIN_LENGTH = 1
export const CHOICE_TEXT_MAX_LENGTH = 120

export const MIN_CHOICES_PER_QUESTION = 2
export const MAX_CHOICES_PER_QUESTION = 4

export const MIN_QUESTIONS_PER_QUIZ = 1
export const MAX_QUESTIONS_PER_QUIZ = 50

/** How many quizzes one host (one `QuizLibrary`) may keep at a time. */
export const MAX_QUIZZES_PER_HOST = 100

/** Per-question answer window. */
export const MIN_TIME_LIMIT_SECONDS = 5
export const MAX_TIME_LIMIT_SECONDS = 120
export const DEFAULT_TIME_LIMIT_SECONDS = 20

/** Player nickname length, in characters after trimming. */
export const NICKNAME_MIN_LENGTH = 1
export const NICKNAME_MAX_LENGTH = 20

/** Hard cap on players in a single room, including those who left. */
export const MAX_PLAYERS_PER_ROOM = 200

/** Join codes are exactly six digits, leading zeros included. */
export const JOIN_CODE_LENGTH = 6
export const JOIN_CODE_REGEX = /^\d{6}$/

/**
 * How many random join codes the API tries before giving up when the room it
 * picked is already live.
 */
export const JOIN_CODE_ATTEMPTS = 8

/** Host keys are opaque secrets; 32 bytes is 256 bits of entropy. */
export const HOST_KEY_BYTES = 32

/** Host keys travel as lowercase hex, which is what `generateHostKey` returns. */
export const HOST_KEY_REGEX = /^[0-9a-f]{64}$/

/** Rejoin tokens are opaque secrets of the same size as host keys. */
export const PLAYER_TOKEN_BYTES = 32

/**
 * How long an unfinished room survives without host or player activity, and
 * how long a finished game's final standings stay readable. Both are the same
 * window so the release rule is one number to remember.
 */
export const ROOM_RETENTION_MS = 24 * 60 * 60 * 1000

/** How long a finished game's final standings stay readable. */
export const FINAL_RETENTION_MS = 24 * 60 * 60 * 1000

/** Nicknames are compared case-insensitively inside a room. */
export function normalizeNickname(nickname: string): string {
  return nickname.trim().normalize('NFKC').toLocaleLowerCase('en-US')
}
