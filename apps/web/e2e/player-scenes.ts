import type { GameStatus, PlayerView } from '@openquiz/shared'

export const playerGame = {
  joinCode: '482913',
  quizTitle: 'Under the night sky',
  phase: 'lobby',
  questionCount: 5,
  playerCount: 3,
  maxPlayers: 200,
  canJoin: true,
} satisfies GameStatus

const self = { playerId: 'p2', nickname: 'Nova' }
const players = [{ playerId: 'p1', nickname: 'Cleo' }, self, { playerId: 'p3', nickname: 'Jules' }]
const common = {
  role: 'player',
  joinCode: playerGame.joinCode,
  quizTitle: playerGame.quizTitle,
  questionCount: playerGame.questionCount,
  serverTime: 1_800_000_000_000,
  playerToken: 'a'.repeat(64),
  score: 640,
  ...self,
} as const
const question = {
  index: 1,
  number: 2,
  text: 'Which planet has the shortest year?',
  choices: ['Venus', 'Mercury', 'Earth', 'Mars'].map((text, index) => ({ text, index })),
  timeLimitSeconds: 30,
}
const live = {
  ...common,
  phase: 'question',
  question,
  endsAt: common.serverTime + 25_000,
  answered: false,
  chosenChoiceIndex: null,
} satisfies PlayerView
const rank = 2
function standings(score: number) {
  return [
    { playerId: 'p1', nickname: 'Cleo', score: 1740, rank: 1 },
    { ...self, score, rank },
    { playerId: 'p3', nickname: 'Jules', score: 510, rank: 3 },
  ]
}
const correct = {
  ...common,
  phase: 'reveal',
  question,
  correctChoiceIndex: 1,
  chosenChoiceIndex: 1,
  wasCorrect: true,
  pointsAwarded: 840,
  score: 1480,
  rank,
  choiceCounts: [1, 2, 0, 0],
  leaderboard: standings(1480),
} satisfies PlayerView
const wrong = {
  ...correct,
  chosenChoiceIndex: 0,
  wasCorrect: false,
  pointsAwarded: 0,
  score: common.score,
  leaderboard: standings(common.score),
}

// The clock is deliberately absolute and fixed; the real screen derives its local
// deadline from the difference between endsAt and serverTime, even for a stale device clock.
export const playerViews = {
  lobby: { ...common, phase: 'lobby', score: 0, players, maxPlayers: playerGame.maxPlayers },
  question: live,
  confirmed: { ...live, answered: true, chosenChoiceIndex: 1 },
  expired: { ...live, endsAt: common.serverTime },
  correct,
  wrong,
  noAnswer: { ...wrong, chosenChoiceIndex: null, choiceCounts: [0, 2, 0, 0] },
  leaderboard: {
    ...common,
    phase: 'leaderboard',
    score: correct.score,
    rank,
    questionNumber: question.number,
    isLastQuestion: false,
    leaderboard: correct.leaderboard,
  },
  final: {
    ...common,
    phase: 'final',
    score: correct.score,
    rank,
    playerCount: players.length,
    leaderboard: correct.leaderboard,
  },
} satisfies Record<string, PlayerView>

export type PlayerViewScene = keyof typeof playerViews

const lateStandings = {
  score: 0,
  rank: 3,
  leaderboard: [
    { playerId: 'p1', nickname: 'Cleo', score: 1740, rank: 1 },
    { playerId: 'p3', nickname: 'Jules', score: 510, rank: 2 },
    { ...self, score: 0, rank: 3 },
  ],
}

export const lateJoinViews = {
  lateQuestion: { ...live, score: 0, endsAt: common.serverTime + 15_000 },
  lateReveal: { ...playerViews.noAnswer, ...lateStandings },
  lateLeaderboard: { ...playerViews.leaderboard, ...lateStandings },
} satisfies Record<string, PlayerView>
