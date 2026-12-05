import type { GamePhase, Quiz, QuizQuestion } from '@openquiz/shared'

export interface RoomSnapshot {
  readonly joinCode: string
  readonly hostKeyHash: string
  readonly quiz: Quiz
  readonly phase: GamePhase
  readonly questionIndex: number
  /** Epoch ms: the question deadline or the final retention deadline. */
  readonly deadline: number
}

export function questionAt(room: RoomSnapshot, index = room.questionIndex): QuizQuestion {
  const question = room.quiz.questions[index]
  if (question === undefined) {
    throw new Error('Invalid stored question index')
  }
  return question
}

/** One seat with its published score and private answer for this round. */
export type PlayerRecord = {
  id: string
  token: string
  nickname: string
  score: number
  rank: number
  chosenChoiceIndex: number | null
  pointsAwarded: number
}

/** Hibernatable sockets keep their authenticated identity across evictions. */
export type SocketAttachment =
  | { readonly role: 'host' }
  | { readonly role: 'anonymous' }
  | { readonly role: 'player'; readonly playerId: string }
