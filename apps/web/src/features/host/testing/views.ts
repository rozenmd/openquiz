import type { HostView, LeaderboardEntry, QuestionView } from '@openquiz/shared'

export const joinCode = '046821'
export const quizTitle = 'The night sky'
const players = ['Ada', 'Mira', 'Noah', 'Leo', 'Riley', 'Sam'].map((nickname) => ({
  nickname,
  playerId: nickname.toLowerCase(),
}))
const leaderboard: ReadonlyArray<LeaderboardEntry> = players.map((player, index) => ({
  ...player,
  rank: [1, 2, 2, 4, 5, 6][index] ?? 6,
  score: [968, 902, 902, 780, 601, 0][index] ?? 0,
}))

export function hostView<P extends HostView['phase']>(
  phase: P,
  number?: number,
): Extract<HostView, { phase: P }>
export function hostView(phase: HostView['phase'], number = 1): HostView {
  // Intentionally not the test machine's clock. Only endsAt - serverTime is portable.
  const serverTime = 1_700_000_000_000
  const room = { joinCode, serverTime, role: 'host', quizTitle, questionCount: 2 } as const
  const question: QuestionView = {
    index: number - 1,
    number,
    text:
      number === 1 ? 'Which planet has the most visible rings?' : 'Which star is closest to Earth?',
    choices: (number === 1
      ? ['Jupiter', 'Saturn', 'Uranus', 'Neptune']
      : ['Sirius', 'Polaris', 'The Sun', 'Vega']
    ).map((text, index) => ({ index, text })),
    timeLimitSeconds: 20,
  }
  switch (phase) {
    case 'lobby':
      return { ...room, phase, players, maxPlayers: 200 }
    case 'question':
      return {
        ...room,
        phase,
        question,
        endsAt: serverTime + 12_000,
        answeredCount: 3,
        playerCount: players.length,
      }
    case 'reveal':
      return {
        ...room,
        phase,
        question,
        correctChoiceIndex: number === 1 ? 1 : 2,
        choiceCounts: [1, 3, 1, 0],
        answeredCount: 5,
        playerCount: players.length,
        leaderboard,
      }
    case 'leaderboard':
      return { ...room, phase, questionNumber: number, isLastQuestion: number === 2, leaderboard }
    case 'final':
      return { ...room, phase, playerCount: players.length, leaderboard }
  }
}
