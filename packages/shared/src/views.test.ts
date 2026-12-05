import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import {
  HostFinalViewSchema,
  HostLeaderboardViewSchema,
  HostLobbyViewSchema,
  HostQuestionViewSchema,
  HostRevealViewSchema,
  HostViewSchema,
  PlayerFinalViewSchema,
  PlayerLeaderboardViewSchema,
  PlayerLobbyViewSchema,
  PlayerQuestionViewSchema,
  PlayerRevealViewSchema,
  PlayerViewSchema,
  RoomViewSchema,
} from './views'

const playerToken = '0123456789abcdef0123456789abcdef'
const serverTime = 1_700_000_000_000

const question = {
  index: 0,
  number: 1,
  text: 'Which planet is closest to the sun?',
  choices: [
    { index: 0, text: 'Mercury' },
    { index: 1, text: 'Venus' },
  ],
  timeLimitSeconds: 20,
}

const leaderboard = [{ playerId: 'player-1', nickname: 'Ada', score: 1000, rank: 1 }]

const hostBase = {
  joinCode: '012345',
  serverTime,
  quizTitle: 'Solar system',
  questionCount: 1,
  role: 'host' as const,
}

const playerBase = {
  joinCode: '012345',
  serverTime,
  quizTitle: 'Solar system',
  questionCount: 1,
  role: 'player' as const,
  playerId: 'player-1',
  nickname: 'Ada',
  playerToken,
  score: 0,
}

const hostViews = {
  lobby: {
    ...hostBase,
    phase: 'lobby',
    players: [{ playerId: 'player-1', nickname: 'Ada' }],
    maxPlayers: 200,
  },
  question: {
    ...hostBase,
    phase: 'question',
    question,
    endsAt: serverTime + 20_000,
    answeredCount: 1,
    playerCount: 1,
  },
  reveal: {
    ...hostBase,
    phase: 'reveal',
    question,
    correctChoiceIndex: 0,
    choiceCounts: [1, 0],
    answeredCount: 1,
    playerCount: 1,
    leaderboard,
  },
  leaderboard: {
    ...hostBase,
    phase: 'leaderboard',
    questionNumber: 1,
    isLastQuestion: true,
    leaderboard,
  },
  final: {
    ...hostBase,
    phase: 'final',
    playerCount: 1,
    leaderboard,
  },
}

const playerViews = {
  lobby: {
    ...playerBase,
    phase: 'lobby',
    players: [{ playerId: 'player-1', nickname: 'Ada' }],
    maxPlayers: 200,
  },
  question: {
    ...playerBase,
    phase: 'question',
    question,
    endsAt: serverTime + 20_000,
    answered: false,
    chosenChoiceIndex: null,
  },
  reveal: {
    ...playerBase,
    phase: 'reveal',
    question,
    correctChoiceIndex: 0,
    chosenChoiceIndex: 0,
    wasCorrect: true,
    pointsAwarded: 1000,
    choiceCounts: [1, 0],
    leaderboard,
    rank: 1,
  },
  leaderboard: {
    ...playerBase,
    phase: 'leaderboard',
    questionNumber: 1,
    isLastQuestion: true,
    rank: 1,
    leaderboard,
  },
  final: {
    ...playerBase,
    phase: 'final',
    playerCount: 1,
    rank: 1,
    leaderboard,
  },
}

/** Decodes, then encodes, and checks the wire shape survives unchanged. */
function expectRoundTrip(
  schema: Parameters<typeof Schema.decodeUnknownResult>[0] &
    Parameters<typeof Schema.encodeSync>[0],
  value: unknown,
): void {
  const decoded = Schema.decodeUnknownResult(schema)(value)
  if (Result.isFailure(decoded)) {
    throw new Error(`expected a successful decode: ${String(decoded.failure)}`)
  }
  expect(Schema.encodeSync(schema)(decoded.success)).toEqual(value)
}

describe('host views', () => {
  it('round-trips every phase', () => {
    expectRoundTrip(HostLobbyViewSchema, hostViews.lobby)
    expectRoundTrip(HostQuestionViewSchema, hostViews.question)
    expectRoundTrip(HostRevealViewSchema, hostViews.reveal)
    expectRoundTrip(HostLeaderboardViewSchema, hostViews.leaderboard)
    expectRoundTrip(HostFinalViewSchema, hostViews.final)
  })

  it('decodes through the role union', () => {
    for (const view of Object.values(hostViews)) {
      expectRoundTrip(HostViewSchema, view)
    }
  })

  it('never includes the answer key in a question view', () => {
    expect('correctChoiceIndex' in hostViews.question).toBe(false)
    expect('correctChoiceIndex' in question).toBe(false)
  })
})

describe('player views', () => {
  it('round-trips every phase', () => {
    expectRoundTrip(PlayerLobbyViewSchema, playerViews.lobby)
    expectRoundTrip(PlayerQuestionViewSchema, playerViews.question)
    expectRoundTrip(PlayerRevealViewSchema, playerViews.reveal)
    expectRoundTrip(PlayerLeaderboardViewSchema, playerViews.leaderboard)
    expectRoundTrip(PlayerFinalViewSchema, playerViews.final)
  })

  it('decodes through the role union and keeps the rejoin token', () => {
    for (const view of Object.values(playerViews)) {
      const decoded = Schema.decodeUnknownResult(PlayerViewSchema)(view)
      if (Result.isFailure(decoded)) {
        throw new Error(String(decoded.failure))
      }
      expect(decoded.success.playerToken).toBe(playerToken)
    }
  })
})

describe('RoomViewSchema', () => {
  it('accepts both roles', () => {
    expect(Result.isSuccess(Schema.decodeUnknownResult(RoomViewSchema)(hostViews.lobby))).toBe(true)
    expect(Result.isSuccess(Schema.decodeUnknownResult(RoomViewSchema)(playerViews.question))).toBe(
      true,
    )
  })

  it('rejects a view without a role', () => {
    const { role: _role, ...withoutRole } = hostViews.lobby
    expect(Result.isFailure(Schema.decodeUnknownResult(RoomViewSchema)(withoutRole))).toBe(true)
  })
})
