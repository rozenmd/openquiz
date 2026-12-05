import type { PlayerLobbyView } from '@openquiz/shared'
import { describe, expect, it } from 'vite-plus/test'
import { createFakeRoomConnection } from './room-connection-fake'

const playerLobby: PlayerLobbyView = {
  role: 'player',
  phase: 'lobby',
  joinCode: '123456',
  serverTime: 1_700_000_000_000,
  quizTitle: 'Solar system',
  questionCount: 1,
  playerId: 'player-1',
  nickname: 'Ada',
  playerToken: '0123456789abcdef0123456789abcdef',
  score: 0,
  players: [{ playerId: 'player-1', nickname: 'Ada' }],
  maxPlayers: 200,
}

describe('createFakeRoomConnection', () => {
  it('opens without a socket and records sent messages', () => {
    const connection = createFakeRoomConnection({ role: 'player' })

    connection.connect()
    expect(connection.status).toBe('open')

    connection.join('Ada')
    expect(connection.send({ type: 'player.answer', questionIndex: 0, choiceIndex: 1 })).toBe(true)
    expect(connection.sent).toEqual([
      { type: 'player.join', nickname: 'Ada', playerToken: connection.playerToken },
      { type: 'player.answer', questionIndex: 0, choiceIndex: 1 },
    ])
  })

  it('delivers scripted views and errors to subscribers', () => {
    const connection = createFakeRoomConnection({ role: 'player' })
    const events: Array<string> = []
    connection.subscribe((event) => events.push(event.type))

    connection.connect()
    connection.serverView(playerLobby)
    connection.fail('room_full', 'This room is full')

    expect(connection.view).toEqual(playerLobby)
    expect(events).toEqual(['status', 'view', 'error'])
  })

  it('scripts a terminal close without reconnecting', () => {
    const connection = createFakeRoomConnection({ role: 'host' })
    connection.connect()
    connection.terminate('forbidden', 'Wrong host key')
    connection.connect()
    expect(connection.status).toBe('terminal')
    expect(connection.error).toEqual({ code: 'forbidden', message: 'Wrong host key' })
    expect(connection.send({ type: 'host.start' })).toBe(false)
  })

  it('delivers raw server messages', () => {
    const connection = createFakeRoomConnection({ role: 'player' })
    let received: unknown
    connection.subscribe((event) => {
      if (event.type === 'view') {
        received = event.view
      }
    })

    connection.connect()
    connection.emit({ type: 'view', joinCode: '123456', view: playerLobby })

    expect(received).toEqual(playerLobby)
  })

  it('does not send while disconnected', () => {
    const connection = createFakeRoomConnection({ role: 'player' })

    expect(connection.send({ type: 'host.start' })).toBe(false)
    expect(connection.sent).toEqual([])
  })
})
