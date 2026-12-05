import type { ApiError, ErrorCode } from '@openquiz/shared'
import { HOST_KEY_REGEX } from '@openquiz/shared'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** HTTP status for every shared error code. */
const STATUS_BY_CODE: Record<ErrorCode, ContentfulStatusCode> = {
  invalid_request: 400,
  invalid_message: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  quiz_not_found: 404,
  quiz_conflict: 409,
  game_not_found: 404,
  player_unknown: 404,
  join_code_taken: 409,
  game_already_live: 409,
  game_finished: 409,
  game_not_joinable: 409,
  nickname_taken: 409,
  nickname_invalid: 400,
  room_full: 409,
  wrong_phase: 409,
  wrong_question: 409,
  answer_already_submitted: 409,
  question_closed: 409,
  not_implemented: 501,
  internal: 500,
}

export function statusForErrorCode(code: ErrorCode): ContentfulStatusCode {
  return STATUS_BY_CODE[code]
}

export function apiError(c: Context, code: ErrorCode, message: string): Response {
  return c.json({ error: code, message } satisfies ApiError, statusForErrorCode(code))
}

/**
 * Reads the host key from `Authorization: Bearer <hostKey>`.
 *
 * The web Worker sets that header from the httpOnly `openquiz_host` cookie, so
 * browser JavaScript never sees the secret. Swapping host keys for accounts
 * later means changing only this function.
 */
export function readHostKey(c: Context): string | undefined {
  const header = c.req.header('authorization')
  if (header === undefined) {
    return undefined
  }
  const [scheme, token] = header.split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || token === undefined) {
    return undefined
  }
  return HOST_KEY_REGEX.test(token) ? token : undefined
}
