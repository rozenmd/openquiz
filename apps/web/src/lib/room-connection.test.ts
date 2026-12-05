import type { HostQuestionView, PlayerLobbyView, ServerMessage } from '@openquiz/shared'
import { ROOM_TERMINAL_CLOSE_CODE } from '@openquiz/shared'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { RoomConnectionEvent, RoomSocket } from './room-connection'
import { createRoomConnection, defaultSocketUrl, guardAdvance } from './room-connection'

const PLAYER_TOKEN = 'p'.repeat(64)
const JOIN_CODE = '123456'

const playerLobby: PlayerLobbyView = {
  role: 'player',
  phase: 'lobby',
  joinCode: JOIN_CODE,
  serverTime: 1_700_000_000_000,
  quizTitle: 'Solar system',
  questionCount: 1,
  playerId: 'player-1',
  nickname: 'Ada',
  playerToken: PLAYER_TOKEN,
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
  serverClose(code?: number, reason?: string): void
}

const ignoreOpen = () => undefined
const ignoreMessage = () => undefined
const ignoreClose = () => undefined

function createHarness() {
  const sockets: Array<HarnessSocket> = []
  const createSocket = (url: string): HarnessSocket => {
    let onOpen: () => void = ignoreOpen
    let onMessage: (data: string) => void = ignoreMessage
    let onClose: (code?: number, reason?: string) => void = ignoreClose
    const sent: Array<string> = []
    let clientClosed = false

    const socket: HarnessSocket = {
      send: (data) => {
        sent.push(data)
      },
      // The close event is delivered separately, like a browser's async close.
      close: () => {
        clientClosed = true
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
      serverClose: (code, reason) => onClose(code, reason),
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

function createPlayerConnection(createSocket: (url: string) => RoomSocket) {
  return createRoomConnection({
    joinCode: JOIN_CODE,
    role: 'player',
    playerToken: PLAYER_TOKEN,
    createSocket,
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createRoomConnection', () => {
  it('connects, reports status and sends host.join for the host', () => {
    const harness = createHarness()
    const connection = createRoomConnection({
      joinCode: JOIN_CODE,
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

  it('guards advances with the rendered phase and index even when the connection has a newer view', () => {
    const harness = createHarness()
    const connection = createRoomConnection({
      role: 'host',
      joinCode: JOIN_CODE,
      createSocket: harness.createSocket,
    })
    connection.connect()
    const socket = lastSocket(harness.sockets)
    socket.serverOpen()
    const rendered: HostQuestionView = {
      role: 'host',
      phase: 'question',
      joinCode: JOIN_CODE,
      serverTime: 100_000,
      quizTitle: 'Planets',
      questionCount: 3,
      question: {
        index: 2,
        number: 3,
        text: 'Planet?',
        choices: [
          { index: 0, text: 'Mars' },
          { index: 1, text: 'Venus' },
        ],
        timeLimitSeconds: 10,
      },
      answeredCount: 0,
      playerCount: 2,
      endsAt: 110_000,
    }
    socket.serverMessage({
      type: 'view',
      joinCode: JOIN_CODE,
      view: {
        ...rendered,
        phase: 'leaderboard',
        leaderboard: [],
        isLastQuestion: true,
        questionNumber: 3,
      },
    })
    connection.send(guardAdvance({ type: 'host.advance' }, rendered))
    connection.send({ type: 'host.advance' })
    expect(sentMessages(socket)).toEqual([
      { type: 'host.join' },
      { type: 'host.advance', expected: { phase: 'question', questionIndex: 2 } },
      { type: 'host.advance', expected: { phase: 'leaderboard', questionIndex: 2 } },
    ])
  })

  it('decodes server views and keeps the player token', () => {
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)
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
      joinCode: JOIN_CODE,
      view: playerLobby,
    })

    expect(connection.view).toEqual(playerLobby)
    expect(views).toEqual([playerLobby])
  })

  it('sends player.join with the token the client generated before connecting', () => {
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)

    connection.connect()
    lastSocket(harness.sockets).serverOpen()
    connection.join('Ada')

    expect(sentMessages(lastSocket(harness.sockets))).toEqual([
      { type: 'player.join', nickname: 'Ada', playerToken: PLAYER_TOKEN },
    ])
  })

  it('rejoins with the player token after a dropped connection', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)

    connection.connect()
    const first = lastSocket(harness.sockets)
    first.serverOpen()
    first.serverMessage({ type: 'view', joinCode: JOIN_CODE, view: playerLobby })

    first.serverClose()
    expect(connection.status).toBe('reconnecting')

    vi.advanceTimersByTime(500)
    expect(harness.sockets).toHaveLength(2)

    const second = lastSocket(harness.sockets)
    second.serverOpen()
    expect(sentMessages(second)).toEqual([{ type: 'player.rejoin', playerToken: PLAYER_TOKEN }])
  })

  it('rejoins with the token from a manually restored seat after a drop', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)
    const savedToken = 's'.repeat(64)

    connection.connect()
    const first = lastSocket(harness.sockets)
    first.serverOpen()

    // A reloaded page persists the seat token and restores it through the
    // public send() API rather than the generated join token.
    expect(connection.send({ type: 'player.rejoin', playerToken: savedToken })).toBe(true)
    first.serverMessage({
      type: 'view',
      joinCode: JOIN_CODE,
      view: { ...playerLobby, playerToken: savedToken },
    })
    expect(connection.view).toEqual({ ...playerLobby, playerToken: savedToken })

    first.serverClose()
    vi.advanceTimersByTime(500)
    const second = lastSocket(harness.sockets)
    second.serverOpen()

    expect(sentMessages(second)).toEqual([{ type: 'player.rejoin', playerToken: savedToken }])
  })

  it('retries the join with the same token when the first view never arrived', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)

    connection.connect()
    const first = lastSocket(harness.sockets)
    first.serverOpen()
    connection.join('Ada')

    // The room reserved the seat but the phone lost the connection before the
    // first view arrived.
    first.serverClose()
    vi.advanceTimersByTime(500)

    const second = lastSocket(harness.sockets)
    second.serverOpen()
    expect(sentMessages(second)).toEqual([
      { type: 'player.join', nickname: 'Ada', playerToken: PLAYER_TOKEN },
    ])
  })

  it('backs off exponentially between reconnects', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)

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

  it('ignores a retired socket that closes after a reconnect', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)

    connection.connect()
    const first = lastSocket(harness.sockets)
    first.serverOpen()

    connection.disconnect()
    connection.connect()
    const second = lastSocket(harness.sockets)
    second.serverOpen()
    connection.join('Ada')
    expect(connection.status).toBe('open')

    // The first socket's close event arrives late; it must not schedule a
    // reconnect, retire the current socket or block sends.
    first.serverClose()
    expect(connection.status).toBe('open')
    vi.advanceTimersByTime(30_000)
    expect(harness.sockets).toHaveLength(2)
    expect(connection.send({ type: 'player.rejoin', playerToken: PLAYER_TOKEN })).toBe(true)
    expect(sentMessages(second)).toEqual([
      { type: 'player.join', nickname: 'Ada', playerToken: PLAYER_TOKEN },
      { type: 'player.rejoin', playerToken: PLAYER_TOKEN },
    ])

    // ...and the retired socket's frames are ignored too.
    first.serverMessage({ type: 'view', joinCode: JOIN_CODE, view: playerLobby })
    expect(connection.view).toBeNull()
  })

  it('reports malformed frames as invalid_message', () => {
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)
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
    const connection = createPlayerConnection(harness.createSocket)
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

  it('stops reconnecting on terminal close and retains the typed error', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)
    connection.connect()
    const socket = lastSocket(harness.sockets)
    socket.serverOpen()
    socket.serverMessage({ type: 'error', code: 'game_not_found', message: 'No such room' })
    socket.serverClose(ROOM_TERMINAL_CLOSE_CODE, 'game_not_found')
    expect(connection.status).toBe('terminal')
    expect(connection.error).toEqual({ code: 'game_not_found', message: 'No such room' })
    connection.connect()
    vi.advanceTimersByTime(30_000)
    expect(harness.sockets).toHaveLength(1)
  })

  it('only sends while the socket is open', () => {
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)

    expect(connection.send({ type: 'player.answer', questionIndex: 0, choiceIndex: 1 })).toBe(false)
    connection.connect()
    expect(connection.send({ type: 'player.answer', questionIndex: 0, choiceIndex: 1 })).toBe(false)

    lastSocket(harness.sockets).serverOpen()
    expect(connection.send({ type: 'player.answer', questionIndex: 0, choiceIndex: 1 })).toBe(true)
    expect(sentMessages(lastSocket(harness.sockets))).toEqual([
      { type: 'player.answer', questionIndex: 0, choiceIndex: 1 },
    ])
  })

  it('stops reconnecting when the caller disconnects', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const connection = createPlayerConnection(harness.createSocket)

    connection.connect()
    const first = lastSocket(harness.sockets)
    first.serverOpen()
    connection.disconnect()

    expect(connection.status).toBe('closed')
    expect(first.clientClosed).toBe(true)

    // Even when the browser delivers the close event after disconnect, the
    // client stays closed.
    first.serverClose()
    expect(connection.status).toBe('closed')
    vi.advanceTimersByTime(30_000)
    expect(harness.sockets).toHaveLength(1)
  })

  it('builds a same-origin socket URL with the role query', () => {
    const url = new URL(defaultSocketUrl(JOIN_CODE, 'player'))
    expect(url.pathname).toBe('/rooms/123456/ws')
    expect(url.searchParams.get('role')).toBe('player')
    expect(url.protocol).toBe('ws:')
  })
})
