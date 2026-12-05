import type {
  ClientMessage,
  ErrorCode,
  GamePhase,
  GameStatus,
  PlayerAnswerMessage,
  RoomInitRequest,
  RoomInitResult,
} from '@openquiz/shared'
import {
  FINAL_RETENTION_MS,
  MAX_PLAYERS_PER_ROOM,
  ROOM_TERMINAL_CLOSE_CODE,
  RoomInitRequestSchema,
  encodeServerMessage,
  hashHostKey,
  joinBlockedReason,
  normalizeNickname,
  parseClientMessage,
  scoreAnswer,
  serverErrorMessage,
} from '@openquiz/shared'
import { DurableObject } from 'cloudflare:workers'
import { Result, Schema } from 'effect'
import type { ApiEnv } from '../env'
import { RoomStore } from './room-store'
import type { PlayerRecord, RoomSnapshot, SocketAttachment } from './types'
import { questionAt } from './types'
import { buildViews } from './views'

const MAX_FRAME_BYTES = 4096
const encoder = new TextEncoder()

type Audience = 'room' | { only: WebSocket } | { hostsAndSeat: string }

/** One authoritative SQLite-backed game, named by join code. Attachments, answers
 * and the question/retention alarm all survive hibernation and eviction. */
export class GameRoom extends DurableObject<ApiEnv> {
  private readonly store: RoomStore

  constructor(ctx: DurableObjectState, env: ApiEnv) {
    super(ctx, env)
    this.store = new RoomStore(ctx.storage)
  }

  async initRoom(input: RoomInitRequest): Promise<RoomInitResult> {
    const decoded = Schema.decodeUnknownResult(RoomInitRequestSchema)(input)
    if (Result.isFailure(decoded)) {
      return { ok: false, code: 'invalid_request' }
    }
    if (!this.store.init(decoded.success)) {
      // A collision can be the first wake of a room stored before expiry
      // existed: give it a window and an alarm, then let the allocator move on.
      const existing = this.store.read()
      if (existing !== null && existing.expiresAt === null) {
        await this.adopt(existing, Date.now())
      }
      return { ok: false, code: 'game_already_live' }
    }
    // A room that is never opened must still release its join code.
    const room = this.store.read()
    if (room !== null) {
      await this.adopt(room, Date.now())
    }
    return { ok: true }
  }

  async getStatus(): Promise<GameStatus | null> {
    const room = this.store.read()
    if (room === null) {
      return null
    }
    const now = Date.now()
    const expiresAt = room.expiresAt ?? (await this.adopt(room, now))
    if (isDue(room, expiresAt, now)) {
      await this.onDeadline(room, expiresAt, now)
      return this.getStatus()
    }
    const playerCount = this.store.playerCount()
    const blocked = joinBlockedReason({
      phase: room.phase,
      playerCount,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
    })
    const status: GameStatus = {
      joinCode: room.joinCode,
      phase: room.phase,
      quizTitle: room.quiz.title,
      questionCount: room.quiz.questions.length,
      playerCount,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      canJoin: blocked === undefined,
    }
    return blocked === undefined ? status : { ...status, joinBlockedReason: blocked }
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.endsWith('/ws')) {
      return roomErrorResponse(404, 'not_found', 'unknown game room route')
    }
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return roomErrorResponse(426, 'invalid_request', 'this route only accepts WebSocket upgrades')
    }
    const wantsHost = url.searchParams.get('role') === 'host'
    const key = wantsHost ? readBearerToken(request.headers.get('authorization')) : null
    const hash = key === null ? null : await hashHostKey(key)
    // The code may have expired during asynchronous hashing: check the current game.
    const now = Date.now()
    const room = this.store.read()
    if (room === null) {
      return rejectedUpgrade('game_not_found', 'no game with that join code')
    }
    const expiresAt = room.expiresAt ?? (await this.adopt(room, now))
    if (isExpired(room, expiresAt, now)) {
      return rejectedUpgrade('game_not_found', 'no game with that join code')
    }
    if (wantsHost && hash !== room.hostKeyHash) {
      return rejectedUpgrade('forbidden', 'the host key does not match this game')
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    attach(server, wantsHost ? { role: 'host' } : { role: 'anonymous' })
    // Opening a lobby or rejoining is activity: hold the code for another window.
    await this.arm(room, this.store.touch(now))
    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, frame: string | ArrayBuffer): Promise<void> {
    if (ws.readyState !== WebSocket.OPEN) {
      return
    }
    const now = Date.now()
    if (
      typeof frame !== 'string' ||
      frame.length > MAX_FRAME_BYTES ||
      encoder.encode(frame).byteLength > MAX_FRAME_BYTES
    ) {
      sendError(ws, 'invalid_message', 'expected a text frame of at most 4 KiB')
      return
    }
    const message = decodeFrame(frame)
    if (message === null) {
      sendError(ws, 'invalid_message', 'expected a valid room command')
      return
    }
    const room = this.store.read()
    if (room === null) {
      terminate(ws, 'game_not_found', 'this game is no longer available')
      return
    }
    const seat = attachment(ws)
    const expiresAt = room.expiresAt ?? (await this.adopt(room, now))
    if (isDue(room, expiresAt, now)) {
      // Delayed alarm delivery cannot extend a round. A host advancing the
      // question at its deadline must not advance twice and skip the reveal.
      if (isExpired(room, expiresAt, now)) {
        // The room retired every socket, including this one, with the terminal error.
        await this.onDeadline(room, expiresAt, now)
        return
      }
      if (message.type === 'player.answer' && seat.role === 'player') {
        sendError(ws, 'question_closed', 'the answer window has closed')
        await this.onDeadline(room, expiresAt, now)
        return
      }
      await this.onDeadline(room, expiresAt, now)
      if (message.type === 'host.advance' && seat.role === 'host') {
        return
      }
      // Re-read after yielding, rather than applying a command to a stale snapshot.
      await this.webSocketMessage(ws, frame)
      return
    }
    // A valid frame is host or player activity: keep an unfinished room alive.
    await this.arm(room, this.store.touch(now))
    switch (message.type) {
      case 'player.join':
      case 'player.rejoin':
        await this.join(ws, seat, room, message, now)
        return
      case 'player.answer':
        if (seat.role !== 'player') {
          sendError(ws, 'unauthorized', 'join the game before answering')
          return
        }
        await this.answer(ws, room, seat.playerId, message, now)
        return
      case 'host.join':
      case 'host.start':
      case 'host.advance':
      case 'host.end':
        if (seat.role !== 'host') {
          sendError(ws, 'unauthorized', 'this connection is not the host')
          return
        }
        if (message.type === 'host.join') {
          this.publish(room, now, { only: ws })
          return
        }
        await this.hostCommand(ws, room, message, now)
    }
  }

  private async join(
    ws: WebSocket,
    seat: SocketAttachment,
    room: RoomSnapshot,
    message: Extract<ClientMessage, { type: 'player.join' | 'player.rejoin' }>,
    now: number,
  ): Promise<void> {
    // Idempotent join survives a lost first view even after the game starts.
    let id = this.store.playerByToken(message.playerToken)
    let audience: Audience = { only: ws }
    if (seat.role === 'host' || (seat.role === 'player' && seat.playerId !== id)) {
      sendError(ws, 'forbidden', 'this socket already has a different identity')
      return
    }
    if (id === undefined) {
      if (message.type === 'player.rejoin') {
        terminate(ws, 'player_unknown', 'this join token is not valid for this game')
        return
      }
      const blocked = joinBlockedReason({
        phase: room.phase,
        playerCount: this.store.playerCount(),
        maxPlayers: MAX_PLAYERS_PER_ROOM,
      })
      if (blocked !== undefined) {
        terminate(ws, blocked, 'this game is not accepting new players')
        return
      }
      const reserved = this.store.reservePlayer(
        message.nickname,
        normalizeNickname(message.nickname),
        message.playerToken,
        now,
      )
      if (reserved === null) {
        sendError(ws, 'nickname_taken', 'someone in this room already uses that nickname')
        return
      }
      id = reserved
      // Only hosts have a roster count during a question. Other phases show the
      // roster or standings to everyone. A rejoin alone changes neither.
      audience = room.phase === 'question' ? { hostsAndSeat: id } : 'room'
    }
    attach(ws, { role: 'player', playerId: id })
    await this.updateSeats(room, now, audience)
  }

  private async hostCommand(
    ws: WebSocket,
    room: RoomSnapshot,
    command: Extract<ClientMessage, { type: 'host.start' | 'host.advance' | 'host.end' }>,
    now: number,
  ): Promise<void> {
    if (
      command.type === 'host.advance' &&
      command.expected !== undefined &&
      (command.expected.phase !== room.phase ||
        command.expected.questionIndex !== room.questionIndex)
    ) {
      // A stale click or duplicate does not advance another phase. Resync this host only.
      this.publish(room, now, { only: ws })
      return
    }
    if (room.phase === 'final') {
      sendError(ws, 'game_finished', 'the game has finished')
      return
    }
    if (command.type === 'host.end') {
      await this.enter(room, 'final', now)
      return
    }
    if (command.type === 'host.start' && room.phase === 'lobby') {
      await this.enter(room, 'question', now, 0)
      return
    }
    if (command.type === 'host.advance') {
      switch (room.phase) {
        case 'question':
          await this.enter(room, 'reveal', now)
          return
        case 'reveal':
          await this.enter(room, 'leaderboard', now)
          return
        case 'leaderboard': {
          const next = room.questionIndex + 1
          if (next < room.quiz.questions.length) {
            await this.enter(room, 'question', now, next)
          } else {
            await this.enter(room, 'final', now)
          }
          return
        }
        case 'lobby':
          break
      }
    }
    sendError(ws, 'wrong_phase', `${command.type} is not available in ${room.phase}`)
  }

  private async answer(
    ws: WebSocket,
    room: RoomSnapshot,
    id: string,
    message: PlayerAnswerMessage,
    now: number,
  ): Promise<void> {
    if (room.phase === 'final') {
      sendError(ws, 'game_finished', 'the game has finished')
      return
    }
    if (room.phase !== 'question') {
      const closed = room.phase !== 'lobby' && message.questionIndex === room.questionIndex
      sendError(
        ws,
        closed ? 'question_closed' : 'wrong_phase',
        'this question is not open for answers',
      )
      return
    }
    if (message.questionIndex !== room.questionIndex) {
      sendError(ws, 'wrong_question', 'this is not the current question')
      return
    }
    const question = questionAt(room)
    if (message.choiceIndex >= question.choices.length) {
      sendError(ws, 'invalid_message', 'this question has no such choice')
      return
    }
    const startedAt = room.deadline - question.timeLimitSeconds * 1000
    const points = scoreAnswer({
      correct: question.correctChoiceIndex === message.choiceIndex,
      elapsedMs: now - startedAt,
      timeLimitSeconds: question.timeLimitSeconds,
    })
    if (!this.store.answer(room.questionIndex, id, message.choiceIndex, points)) {
      sendError(ws, 'answer_already_submitted', 'this player already answered')
      return
    }
    await this.updateSeats(room, now, { hostsAndSeat: id })
  }

  private async updateSeats(room: RoomSnapshot, now: number, audience: Audience): Promise<void> {
    const players = this.store.players(room.questionIndex)
    if (room.phase === 'question' && this.everyoneAnswered(players)) {
      await this.enter(room, 'reveal', now)
    } else {
      this.publish(room, now, audience, players)
    }
  }

  /** Count seats, not tabs. With nobody connected leave the window open for a rejoin. */
  private everyoneAnswered(players: ReadonlyArray<PlayerRecord>, departing?: WebSocket): boolean {
    const answered = new Set(players.flatMap((p) => (p.chosenChoiceIndex === null ? [] : [p.id])))
    let any = false
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === departing || ws.readyState !== WebSocket.OPEN) {
        continue
      }
      const seat = attachment(ws)
      if (seat.role === 'player') {
        any = true
        if (!answered.has(seat.playerId)) {
          return false
        }
      }
    }
    return any
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const room = this.store.read()
    if (room?.phase !== 'question' || attachment(ws).role !== 'player') {
      return
    }
    const now = Date.now()
    if (now >= room.deadline || this.everyoneAnswered(this.store.players(room.questionIndex), ws)) {
      await this.enter(room, 'reveal', now)
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws)
  }

  private async enter(
    room: RoomSnapshot,
    phase: GamePhase,
    now: number,
    index = room.questionIndex,
  ): Promise<void> {
    const deadline =
      phase === 'question'
        ? now + questionAt(room, index).timeLimitSeconds * 1000
        : phase === 'final'
          ? now + FINAL_RETENTION_MS
          : 0
    const next = this.store.setPhase(room, phase, index, deadline)
    // A phase change is activity. Issue both writes without yielding: the DO's
    // storage/output gates commit the new state and its durable wakeup before
    // releasing the new views. The alarm always stays set, at the earlier of
    // the question deadline and the room expiry.
    const scheduled = this.ctx.storage.setAlarm(alarmAt(next, this.store.touch(now)))
    this.publish(next, now)
    await scheduled
  }

  override async alarm(): Promise<void> {
    const room = this.store.read()
    if (room === null) {
      return
    }
    const now = Date.now()
    const expiresAt = room.expiresAt ?? (await this.adopt(room, now))
    if (isDue(room, expiresAt, now)) {
      await this.onDeadline(room, expiresAt, now)
      return
    }
    // An old or retried alarm must not finish a newer question or expire a fresh room.
    await this.arm(room, expiresAt)
  }

  private async onDeadline(room: RoomSnapshot, expiresAt: number, now: number): Promise<void> {
    if (room.phase !== 'final' && now >= expiresAt) {
      await this.retire('game_not_found', 'this game is no longer available')
      return
    }
    if (room.phase === 'question') {
      await this.enter(room, 'reveal', now)
    } else if (room.phase === 'final') {
      await this.retire('game_finished', 'this game has expired')
    }
  }

  /** Closes every socket, including authenticated hosts, then releases the code. */
  private async retire(code: ErrorCode, message: string): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      for (const socket of this.ctx.getWebSockets()) {
        if (socket.readyState === WebSocket.OPEN) {
          terminate(socket, code, message)
        }
      }
      // Do not cancel the durable retry before erasing the data.
      await this.store.erase()
      await this.ctx.storage.deleteAlarm()
    })
  }

  /** Gives a room stored before expiry existed its first window and alarm. */
  private async adopt(room: RoomSnapshot, now: number): Promise<number> {
    const expiresAt = this.store.touch(now)
    await this.arm(room, expiresAt)
    return expiresAt
  }

  private async arm(room: RoomSnapshot, expiresAt: number): Promise<void> {
    await this.ctx.storage.setAlarm(alarmAt(room, expiresAt))
  }

  private publish(
    room: RoomSnapshot,
    now: number,
    audience: Audience = 'room',
    players = this.store.players(room.questionIndex),
  ): void {
    const views = buildViews(room, players, now)
    const seats = new Map(players.map((p) => [p.id, p]))
    const sockets =
      audience !== 'room' && 'only' in audience ? [audience.only] : this.ctx.getWebSockets()
    for (const ws of sockets) {
      if (ws.readyState !== WebSocket.OPEN) {
        continue
      }
      const seat = attachment(ws)
      if (
        audience !== 'room' &&
        'hostsAndSeat' in audience &&
        seat.role === 'player' &&
        seat.playerId !== audience.hostsAndSeat
      ) {
        continue
      }
      const player = seat.role === 'player' ? seats.get(seat.playerId) : undefined
      const view =
        seat.role === 'host' ? views.host : player === undefined ? null : views.player(player)
      if (view !== null) {
        ws.send(encodeServerMessage({ type: 'view', joinCode: room.joinCode, view }))
      }
    }
  }
}

/** The next moment this room must wake: a question deadline or its expiry. */
function alarmAt(room: RoomSnapshot, expiresAt: number): number {
  if (room.phase === 'final') {
    return room.deadline
  }
  return room.phase === 'question' ? Math.min(room.deadline, expiresAt) : expiresAt
}

function isExpired(room: RoomSnapshot, expiresAt: number, now: number): boolean {
  return room.phase === 'final' ? now >= room.deadline : now >= expiresAt
}

function isDue(room: RoomSnapshot, expiresAt: number, now: number): boolean {
  return isExpired(room, expiresAt, now) || (room.phase === 'question' && now >= room.deadline)
}

function decodeFrame(frame: string): ClientMessage | null {
  try {
    const parsed = parseClientMessage(frame)
    return parsed.ok ? parsed.value : null
  } catch {
    return null
  }
}

function attach(ws: WebSocket, value: SocketAttachment): void {
  ws.serializeAttachment(value)
}

function attachment(ws: WebSocket): SocketAttachment {
  const value: unknown = ws.deserializeAttachment()
  if (typeof value === 'object' && value !== null && 'role' in value) {
    if (value.role === 'host') {
      return { role: 'host' }
    }
    if (value.role === 'player' && 'playerId' in value && typeof value.playerId === 'string') {
      return { role: 'player', playerId: value.playerId }
    }
  }
  return { role: 'anonymous' }
}

function readBearerToken(header: string | null): string | null {
  return /^Bearer (\S+)$/i.exec(header ?? '')?.[1] ?? null
}

function roomErrorResponse(status: number, code: ErrorCode, message: string): Response {
  return Response.json({ error: code, message }, { status })
}

function rejectedUpgrade(code: ErrorCode, message: string): Response {
  const { 0: client, 1: server } = new WebSocketPair()
  server.accept()
  terminate(server, code, message)
  return new Response(null, { status: 101, webSocket: client })
}

function sendError(ws: WebSocket, code: ErrorCode, message: string): void {
  ws.send(encodeServerMessage(serverErrorMessage(code, message)))
}

function terminate(ws: WebSocket, code: ErrorCode, message: string): void {
  sendError(ws, code, message)
  ws.close(ROOM_TERMINAL_CLOSE_CODE, code)
}
