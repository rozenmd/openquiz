import type { PlayerLobbyView, ServerMessage } from '@openquiz/shared'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { RoomConnectionEvent, RoomSocket } from './room-connection'
import { createRoomConnection, defaultSocketUrl } from './room-connection'

const playerToken = '0123456789abcdef0123456789abcdef'

const playerLobby: PlayerLobbyView = {
  role: 'player',
  phase: 'lobby',
  joinCode: '123456',
  serverTime: 1_700_000_000_000,
  quizTitle: 'Solar system',
  questionCount: 1,
  playerId: 'player-1',
  nickname: 'Ada',
  playerToken,
  score: 0,
  players: [{ playerId: 'player-1', nickname: 'Ada' }],
  maxPlayers: 200,
}

interface HarnessSocket extends RoomSocket {
  readonly sent: ReadonlyArray<string>
  readonly clientClosed: boolean
  serverOpen(): void
  serverMessage(message: ServerMessage): void
  serverRaw(data: string): void
  serverClose(): void
}

const ignoreOpen = () => undefined
const ignoreMessage = () => undefined
const ignoreClose = () => undefined

function createHarness() {
  const sockets: Array<HarnessSocket> = []
  const createSocket = (url: string): HarnessSocket => {
    let onOpen: () => void = ignoreOpen
    let onMessage: (data: string) => void = ignoreMessage
    let onClose: () => void = ignoreClose
    const sent: Array<string> = []
    let clientClosed = false

    const socket: HarnessSocket = {
      send: (data) => {
        sent.push(data)
      },
      close: () => {
        clientClosed = true
        onClose()
      },
      onOpen: (listener) => {
        onOpen = listener
      },
      onMessage: (listener) => {
        onMessage = listener
      },
      onClose: (listener) => {
        onClose = listener
      },
      // The client only reconnects on close, so the harness ignores errors.
      onError: () => undefined,
      get sent() {
        return sent
      },
      get clientClosed() {
        return clientClosed
      },
      serverOpen: () => onOpen(),
      serverMessage: (message) => onMessage(JSON.stringify(message)),
      serverRaw: (data) => onMessage(data),
      serverClose: () => onClose(),
    }
    sockets.push(socket)
    return socket
  }

  return { sockets, createSocket }
}

function lastSocket(sockets: ReadonlyArray<HarnessSocket>): HarnessSocket {
  const socket = sockets.at(-1)
  if (socket === undefined) {
    throw new Error('expected a socket')
  }
  return socket
}

function sentMessages(socket: HarnessSocket): Array<unknown> {
  return socket.sent.map((data) => JSON.parse(data) as unknown)
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createRoomConnection', () => {
  it('connects, reports status and sends host.join for the host', () => {
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'host',
      socketUrl: 'ws://test/rooms/123456/ws?role=host',
      createSocket: harness.createSocket,
    })
    const events: Array<RoomConnectionEvent> = []
    connection.subscribe((event) => events.push(event))

    connection.connect()
    expect(connection.status).toBe('connecting')
    expect(harness.sockets).toHaveLength(1)

    lastSocket(harness.sockets).serverOpen()
    expect(connection.status).toBe('open')
    expect(sentMessages(lastSocket(harness.sockets))).toEqual([{ type: 'host.join' }])
    expect(events.map((event) => event.type)).toEqual(['status', 'status'])
  })

  it('decodes server views and keeps the player token', () => {
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'player',
      createSocket: harness.createSocket,
    })
    const views: Array<unknown> = []
    connection.subscribe((event) => {
      if (event.type === 'view') {
        views.push(event.view)
      }
    })

    connection.connect()
    lastSocket(harness.sockets).serverOpen()
    lastSocket(harness.sockets).serverMessage({
      type: 'view',
      joinCode: '123456',
      view: playerLobby,
    })

    expect(connection.view).toEqual(playerLobby)
    expect(views).toEqual([playerLobby])
  })

  it('rejoins with the player token after a dropped connection', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'player',
      createSocket: harness.createSocket,
    })

    connection.connect()
    const first = lastSocket(harness.sockets)
    first.serverOpen()
    first.serverMessage({ type: 'view', joinCode: '123456', view: playerLobby })

    first.serverClose()
    expect(connection.status).toBe('reconnecting')

    vi.advanceTimersByTime(500)
    expect(harness.sockets).toHaveLength(2)

    const second = lastSocket(harness.sockets)
    second.serverOpen()
    expect(sentMessages(second)).toEqual([{ type: 'player.rejoin', playerToken }])
  })

  it('backs off exponentially between reconnects', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'player',
      createSocket: harness.createSocket,
    })

    connection.connect()
    lastSocket(harness.sockets).serverOpen()
    lastSocket(harness.sockets).serverClose()

    vi.advanceTimersByTime(500)
    expect(harness.sockets).toHaveLength(2)

    lastSocket(harness.sockets).serverClose()
    vi.advanceTimersByTime(500)
    expect(harness.sockets).toHaveLength(2)
    vi.advanceTimersByTime(500)
    expect(harness.sockets).toHaveLength(3)
  })

  it('reports malformed frames as invalid_message', () => {
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'player',
      createSocket: harness.createSocket,
    })
    const errors: Array<RoomConnectionEvent> = []
    connection.subscribe((event) => {
      if (event.type === 'error') {
        errors.push(event)
      }
    })

    connection.connect()
    lastSocket(harness.sockets).serverOpen()
    lastSocket(harness.sockets).serverRaw('not json')

    expect(errors).toEqual([
      { type: 'error', code: 'invalid_message', message: 'message is not valid JSON' },
    ])
  })

  it('surfaces typed server errors', () => {
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'player',
      createSocket: harness.createSocket,
    })
    const errors: Array<RoomConnectionEvent> = []
    connection.subscribe((event) => {
      if (event.type === 'error') {
        errors.push(event)
      }
    })

    connection.connect()
    lastSocket(harness.sockets).serverOpen()
    lastSocket(harness.sockets).serverMessage({
      type: 'error',
      code: 'nickname_taken',
      message: 'Ada is already here',
    })

    expect(errors).toEqual([
      { type: 'error', code: 'nickname_taken', message: 'Ada is already here' },
    ])
  })

  it('only sends while the socket is open', () => {
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'player',
      createSocket: harness.createSocket,
    })

    expect(connection.send({ type: 'player.join', nickname: 'Ada' })).toBe(false)
    connection.connect()
    expect(connection.send({ type: 'player.join', nickname: 'Ada' })).toBe(false)

    lastSocket(harness.sockets).serverOpen()
    expect(connection.send({ type: 'player.join', nickname: 'Ada' })).toBe(true)
    expect(sentMessages(lastSocket(harness.sockets))).toEqual([
      { type: 'player.join', nickname: 'Ada' },
    ])
  })

  it('stops reconnecting when the caller disconnects', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: '123456',
      role: 'player',
      createSocket: harness.createSocket,
    })

    connection.connect()
    lastSocket(harness.sockets).serverOpen()
    connection.disconnect()

    expect(connection.status).toBe('closed')
    expect(lastSocket(harness.sockets).clientClosed).toBe(true)
    vi.advanceTimersByTime(30_000)
    expect(harness.sockets).toHaveLength(1)
  })

  it('builds a same-origin socket URL with the role query', () => {
    const url = new URL(defaultSocketUrl('123456', 'player'))
    expect(url.pathname).toBe('/rooms/123456/ws')
    expect(url.searchParams.get('role')).toBe('player')
    expect(url.protocol).toBe('ws:')
  })
})
