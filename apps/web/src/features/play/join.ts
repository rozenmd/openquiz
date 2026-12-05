import type { ErrorCode, GameStatus } from '@openquiz/shared'
import {
  JOIN_CODE_REGEX,
  joinBlockedReason,
  NicknameSchema,
  PlayerTokenSchema,
} from '@openquiz/shared'
import { Schema } from 'effect'

export const isNickname = Schema.is(NicknameSchema)
const isPlayerToken = Schema.is(PlayerTokenSchema)

/** TanStack search params can be strings (including leading zeroes) or JSON numbers. */
export function codeFromSearch(value: unknown): string | undefined {
  const code = typeof value === 'number' ? String(value) : value
  return typeof code === 'string' && JOIN_CODE_REGEX.test(code) ? code : undefined
}

export function joinProblem(code: ErrorCode): string {
  switch (code) {
    case 'not_found':
    case 'game_not_found':
      return 'No game with that code.'
    case 'game_finished':
      return 'This game has ended.'
    case 'room_full':
      return 'This room is full.'
    case 'invalid_request':
      return 'Enter the six-digit join code.'
    case 'nickname_taken':
      return 'That nickname is taken. Try another.'
    case 'player_unknown':
    case 'unauthorized':
      return 'Your saved place is no longer available. Choose a nickname.'
    default:
      return 'Could not join the game. Try again.'
  }
}

// Tab- and room-scoped: a reload keeps its seat without one game replacing
// another. Storage is optional; the client's in-memory reconnect still works.
export function savedSeat(joinCode: string): string | null {
  try {
    const token = sessionStorage.getItem(`openquiz:player:${joinCode}`)
    return isPlayerToken(token) ? token : null
  } catch {
    return null
  }
}

export function rememberSeat(joinCode: string, token: string | null) {
  try {
    const key = `openquiz:player:${joinCode}`
    if (token === null) {
      sessionStorage.removeItem(key)
    } else {
      sessionStorage.setItem(key, token)
    }
  } catch {
    // Storage is optional, never a reason to abandon a connected game.
  }
}

export function blockedReason(game: GameStatus, token: string | null): string | undefined {
  // canJoin describes a NEW seat. A known player can rejoin in every phase.
  if (token !== null || game.canJoin) {
    return undefined
  }
  const reason = game.joinBlockedReason ?? joinBlockedReason(game)
  // The current question, reveal or leaderboard is also a valid first view.
  return reason === 'game_finished' || reason === 'room_full' ? joinProblem(reason) : undefined
}
