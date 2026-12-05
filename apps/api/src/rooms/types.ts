import type { GamePhase, Quiz } from '@openquiz/shared'

/** The snapshot a room keeps for a whole game. */
export interface RoomSnapshot {
  readonly joinCode: string
  readonly quiz: Quiz
  readonly phase: GamePhase
}

/** A player row, as stored in the room's SQLite database. */
export interface PlayerRecord {
  readonly id: string
  readonly token: string
  readonly nickname: string
  /** `normalizeNickname(nickname)`; unique per room. */
  readonly nicknameKey: string
  readonly score: number
  readonly joinedAt: number
}

/**
 * Stored on every hibernatable socket so the room can rebuild a view after it
 * is evicted without trusting client input.
 */
export type SocketAttachment =
  | { readonly role: 'host' }
  | { readonly role: 'anonymous' }
  | { readonly role: 'player'; readonly playerId: string }
