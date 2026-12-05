import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { JoinCodeSchema, NicknameSchema, joinBlockedReason } from './game'

describe('JoinCodeSchema', () => {
  it('accepts six digits with leading zeros', () => {
    expect(Result.isSuccess(Schema.decodeUnknownResult(JoinCodeSchema)('012345'))).toBe(true)
  })

  it('rejects the wrong length and non-digits', () => {
    for (const code of ['12345', '1234567', '12345a', 'abcdef', '']) {
      expect(Result.isFailure(Schema.decodeUnknownResult(JoinCodeSchema)(code))).toBe(true)
    }
  })
})

describe('NicknameSchema', () => {
  it('accepts a trimmed nickname of 1-20 characters', () => {
    expect(Result.isSuccess(Schema.decodeUnknownResult(NicknameSchema)('Ada'))).toBe(true)
    expect(Result.isSuccess(Schema.decodeUnknownResult(NicknameSchema)('A'.repeat(20)))).toBe(true)
  })

  it('rejects surrounding whitespace, control characters and empty names', () => {
    for (const nickname of [' Ada', 'Ada ', '', 'A'.repeat(21), 'Ada\nLovelace', '   ']) {
      expect(Result.isFailure(Schema.decodeUnknownResult(NicknameSchema)(nickname))).toBe(true)
    }
  })
})

describe('joinBlockedReason', () => {
  it('allows joining a lobby with space', () => {
    expect(joinBlockedReason({ phase: 'lobby', playerCount: 3, maxPlayers: 200 })).toBeUndefined()
  })

  it('blocks a full lobby', () => {
    expect(joinBlockedReason({ phase: 'lobby', playerCount: 200, maxPlayers: 200 })).toBe(
      'room_full',
    )
  })

  it('admits late joiners until full, regardless of the current round phase', () => {
    for (const phase of ['question', 'reveal', 'leaderboard'] as const) {
      expect(joinBlockedReason({ phase, playerCount: 3, maxPlayers: 200 })).toBeUndefined()
      expect(joinBlockedReason({ phase, playerCount: 200, maxPlayers: 200 })).toBe('room_full')
    }
  })

  it('blocks a finished game', () => {
    expect(joinBlockedReason({ phase: 'final', playerCount: 3, maxPlayers: 200 })).toBe(
      'game_finished',
    )
  })
})
