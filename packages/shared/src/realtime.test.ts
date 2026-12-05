import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { ErrorCodeSchema } from './errors'
import {
  ClientMessageSchema,
  ServerMessageSchema,
  decodeClientMessage,
  encodeClientMessage,
  encodeServerMessage,
  parseClientMessage,
  parseServerMessage,
  serverErrorMessage,
} from './realtime'

const clientMessages = [
  { type: 'player.join', nickname: 'Ada', playerToken: 'a'.repeat(64) },
  { type: 'player.rejoin', playerToken: '0123456789abcdef0123456789abcdef' },
  { type: 'player.answer', questionIndex: 0, choiceIndex: 2 },
  { type: 'host.join' },
  { type: 'host.start' },
  { type: 'host.advance' },
  { type: 'host.advance', expected: { phase: 'reveal', questionIndex: 2 } },
  { type: 'host.end' },
]

const playerLobbyView = {
  joinCode: '012345',
  serverTime: 1_700_000_000_000,
  phase: 'lobby',
  quizTitle: 'Solar system',
  questionCount: 1,
  role: 'player',
  playerId: 'player-1',
  nickname: 'Ada',
  playerToken: '0123456789abcdef0123456789abcdef',
  score: 0,
  players: [{ playerId: 'player-1', nickname: 'Ada' }],
  maxPlayers: 200,
}

const viewMessage = {
  type: 'view',
  joinCode: '012345',
  view: playerLobbyView,
}

const errorMessage = { type: 'error', code: 'nickname_taken', message: 'Ada is already here' }

describe('ClientMessageSchema', () => {
  it('round-trips every client message', () => {
    for (const message of clientMessages) {
      const decoded = Schema.decodeUnknownResult(ClientMessageSchema)(message)
      if (Result.isFailure(decoded)) {
        throw new Error(String(decoded.failure))
      }
      expect(JSON.parse(encodeClientMessage(decoded.success))).toEqual(message)
    }
  })

  it('rejects an unknown message type', () => {
    expect(decodeClientMessage({ type: 'player.dance' }).ok).toBe(false)
  })

  it('rejects an answer with an out-of-range choice', () => {
    expect(
      decodeClientMessage({ type: 'player.answer', questionIndex: 0, choiceIndex: 4 }).ok,
    ).toBe(false)
  })

  it('requires the client-generated join token', () => {
    expect(decodeClientMessage({ type: 'player.join', nickname: 'Ada' }).ok).toBe(false)
    expect(
      decodeClientMessage({ type: 'player.join', nickname: 'Ada', playerToken: 'short' }).ok,
    ).toBe(false)
  })

  it('reports invalid JSON as data', () => {
    const parsed = parseClientMessage('{not json')
    expect(parsed).toEqual({ ok: false, message: 'message is not valid JSON' })
  })

  it('parses a raw frame', () => {
    const parsed = parseClientMessage(JSON.stringify(clientMessages[0]))
    expect(parsed.ok).toBe(true)
  })
})

describe('ServerMessageSchema', () => {
  it('round-trips a view message carrying a player view', () => {
    const decoded = Schema.decodeUnknownResult(ServerMessageSchema)(viewMessage)
    if (Result.isFailure(decoded)) {
      throw new Error(String(decoded.failure))
    }
    expect(JSON.parse(encodeServerMessage(decoded.success))).toEqual(viewMessage)
  })

  it('round-trips an error message', () => {
    const decoded = parseServerMessage(JSON.stringify(errorMessage))
    expect(decoded).toEqual({ ok: true, value: errorMessage })
  })

  it('rejects a view message whose view is malformed', () => {
    const parsed = parseServerMessage(
      JSON.stringify({ ...viewMessage, view: { ...playerLobbyView, phase: 'limbo' } }),
    )
    expect(parsed.ok).toBe(false)
  })

  it('builds typed error messages', () => {
    const message = serverErrorMessage('room_full', 'This room is full')
    expect(Schema.encodeSync(ServerMessageSchema)(message)).toEqual({
      type: 'error',
      code: 'room_full',
      message: 'This room is full',
    })
  })

  it('keeps the error code list exhaustive for the room engine', () => {
    expect(ErrorCodeSchema.literals).toContain('not_implemented')
    expect(ErrorCodeSchema.literals).toContain('player_unknown')
  })
})
