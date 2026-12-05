import type {
  ClientMessage,
  ErrorCode,
  GamePhase,
  GameStatus,
  HostView,
  Nickname,
  PlayerView,
  Quiz,
  RoomInitRequest,
  RoomInitResult,
} from '@openquiz/shared'
import {
  GamePhaseSchema,
  MAX_PLAYERS_PER_ROOM,
  QuizSchema,
  ROOM_TERMINAL_CLOSE_CODE,
  RoomInitRequestSchema,
  encodeServerMessage,
  hashHostKey,
  joinBlockedReason,
  normalizeNickname,
  parseClientMessage,
  serverErrorMessage,
} from '@openquiz/shared'
import { DurableObject } from 'cloudflare:workers'
import { Result, Schema } from 'effect'
import type { ApiEnv } from '../env'
import type { PlayerRecord, RoomSnapshot, SocketAttachment } from './types'
import { hostLobbyView, playerLobbyView } from './views'

type RoomRow = {
  join_code: string
  host_key_hash: string
  quiz: string
  phase: string
}

type PlayerRow = {
  id: string
  token: string
  nickname: string
  nickname_key: string
  score: number
  joined_at: number
}

/**
 * One `GameRoom` Durable Object per live game, named by join code. It owns all
 * game state in SQLite and the hibernatable WebSockets of the room.
 *
 * This skeleton implements initialisation, room status and the lobby half of
 * the realtime protocol so the web client and the tests have something real to
 * talk to. Worker C owns the rest of the engine (`player.answer`,
 * `host.start`, `host.advance`, `host.end`) and every non-lobby view.
 *
 * Rules that already hold here:
 *  - a room refuses a second `initRoom` (`game_already_live`), so the creator
 *    retries with another join code;
 *  - nicknames are unique per room, case-insensitively, and at most
 *    `MAX_PLAYERS_PER_ROOM` players may join;
 *  - host connections are authenticated against `sha256(hostKey)`; a player
 *    connection carries the token its phone generated, so retrying a join
 *    after a lost first view returns the same seat;
 *  - the server pushes a full view per client, never deltas.
 */
export class GameRoom extends DurableObject<ApiEnv> {
  /** Only initRoom creates tables; looking up an unused code must not allocate storage. */
  private createSchema(): void {
    this.ctx.storage.sql
      .exec(
        `CREATE TABLE IF NOT EXISTS room (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            join_code TEXT NOT NULL,
            host_key_hash TEXT NOT NULL,
            quiz TEXT NOT NULL,
            phase TEXT NOT NULL
          )`,
      )
      .toArray()
    this.ctx.storage.sql
      .exec(
        `CREATE TABLE IF NOT EXISTS players (
            id TEXT PRIMARY KEY,
            token TEXT NOT NULL UNIQUE,
            nickname TEXT NOT NULL,
            nickname_key TEXT NOT NULL UNIQUE,
            score INTEGER NOT NULL DEFAULT 0,
            joined_at INTEGER NOT NULL
          )`,
      )
      .toArray()
  }

  // -------------------------------------------------------------------------
  // Typed RPC surface used by the API Worker
  // -------------------------------------------------------------------------

  /** Snapshot a quiz into a fresh room. Fails while a room is already live. */
  async initRoom(input: RoomInitRequest): Promise<RoomInitResult> {
    const decoded = Schema.decodeUnknownResult(RoomInitRequestSchema)(input)
    if (Result.isFailure(decoded)) {
      return { ok: false, code: 'invalid_request' }
    }
    if (this.readRoomRow() !== null) {
      return { ok: false, code: 'game_already_live' }
    }

    this.createSchema()
    const request = decoded.success
    this.ctx.storage.sql
      .exec(
        'INSERT INTO room (id, join_code, host_key_hash, quiz, phase) VALUES (1, ?, ?, ?, ?)',
        request.joinCode,
        request.hostKeyHash,
        JSON.stringify(request.quiz),
        'lobby',
      )
      .toArray()

    return { ok: true }
  }

  /** Public status for `GET /games/:code`; `null` when the code is unused. */
  async getStatus(): Promise<GameStatus | null> {
    const room = this.readRoom()
    if (room === null) {
      return null
    }

    const playerCount = this.playerCount()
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

  // -------------------------------------------------------------------------
  // WebSocket entry point (Hibernation API)
  // -------------------------------------------------------------------------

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
    const row = this.readRoomRow()
    if (row === null) {
      return rejectedUpgrade('game_not_found', 'no game with that join code')
    }
    if (wantsHost && hash !== row.host_key_hash) {
      return rejectedUpgrade('forbidden', 'the host key does not match this game')
    }

    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]
    this.ctx.acceptWebSocket(server)
    this.setAttachment(server, wantsHost ? { role: 'host' } : { role: 'anonymous' })

    return new Response(null, { status: 101, webSocket: client })
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') {
      this.sendError(ws, 'invalid_message', 'binary frames are not supported')
      return
    }

    const parsed = parseClientMessage(message)
    if (!parsed.ok) {
      this.sendError(ws, 'invalid_message', parsed.message)
      return
    }

    await this.handleMessage(ws, parsed.value)
  }

  // -------------------------------------------------------------------------
  // Realtime protocol
  // -------------------------------------------------------------------------

  private handleMessage(ws: WebSocket, message: ClientMessage): Promise<void> {
    switch (message.type) {
      case 'player.join':
        this.joinPlayer(ws, message.nickname, message.playerToken)
        return Promise.resolve()
      case 'player.rejoin':
        this.rejoinPlayer(ws, message.playerToken)
        return Promise.resolve()
      case 'host.join':
        this.hostJoin(ws)
        return Promise.resolve()
      case 'player.answer':
        if (this.readAttachment(ws).role !== 'player') {
          this.sendError(ws, 'unauthorized', 'join the game before answering')
          return Promise.resolve()
        }
        this.sendError(ws, 'not_implemented', 'answers are implemented by the game room engine')
        return Promise.resolve()
      case 'host.start':
      case 'host.advance':
      case 'host.end':
        if (this.readAttachment(ws).role !== 'host') {
          this.sendError(ws, 'unauthorized', 'this connection is not the host')
          return Promise.resolve()
        }
        this.sendError(
          ws,
          'not_implemented',
          `${message.type} is implemented by the game room engine`,
        )
        return Promise.resolve()
      default: {
        const unreachable: never = message
        return Promise.resolve(unreachable)
      }
    }
  }

  private joinPlayer(ws: WebSocket, nickname: Nickname, playerToken: string): void {
    const room = this.readRoom()
    if (room === null) {
      this.sendError(ws, 'game_not_found', 'this game is no longer available')
      return
    }

    // The phone generates its token before the first join. If it retries after
    // losing the first view, the token is already stored: return that seat
    // instead of allocating a second one (or failing on its own nickname).
    const existing = this.findPlayerByToken(playerToken)
    if (existing !== null) {
      this.setAttachment(ws, { role: 'player', playerId: existing.id })
      this.broadcastLobby()
      return
    }

    if (room.phase !== 'lobby') {
      terminate(
        ws,
        room.phase === 'final' ? 'game_finished' : 'game_not_joinable',
        'this game is no longer accepting new players',
      )
      return
    }
    if (this.playerCount() >= MAX_PLAYERS_PER_ROOM) {
      terminate(ws, 'room_full', 'this room is full')
      return
    }

    const nicknameKey = normalizeNickname(nickname)
    if (this.findPlayerByNickname(nicknameKey) !== null) {
      this.sendError(ws, 'nickname_taken', 'someone in this room already uses that nickname')
      return
    }

    const player: PlayerRecord = {
      id: crypto.randomUUID(),
      token: playerToken,
      nickname,
      nicknameKey,
      score: 0,
      joinedAt: Date.now(),
    }
    this.ctx.storage.sql
      .exec(
        'INSERT INTO players (id, token, nickname, nickname_key, score, joined_at) VALUES (?, ?, ?, ?, ?, ?)',
        player.id,
        player.token,
        player.nickname,
        player.nicknameKey,
        player.score,
        player.joinedAt,
      )
      .toArray()

    this.setAttachment(ws, { role: 'player', playerId: player.id })
    this.broadcastLobby()
  }

  private rejoinPlayer(ws: WebSocket, playerToken: string): void {
    const player = this.findPlayerByToken(playerToken)
    if (player === null) {
      terminate(ws, 'player_unknown', 'this join token is not valid for this game')
      return
    }

    this.setAttachment(ws, { role: 'player', playerId: player.id })
    this.broadcastLobby()
  }

  private hostJoin(ws: WebSocket): void {
    if (this.readAttachment(ws).role !== 'host') {
      this.sendError(ws, 'unauthorized', 'this connection is not the host')
      return
    }
    const room = this.readRoom()
    if (room === null) {
      this.sendError(ws, 'game_not_found', 'this game is no longer available')
      return
    }
    if (room.phase !== 'lobby') {
      this.sendError(
        ws,
        'not_implemented',
        'non-lobby views are implemented by the game room engine',
      )
      return
    }
    this.send(ws, room.joinCode, hostLobbyView(room, this.listPlayers(), Date.now()))
  }

  /** Sends every connected socket its current lobby view. */
  private broadcastLobby(): void {
    const room = this.readRoom()
    if (room === null) {
      return
    }
    const players = this.listPlayers()
    const serverTime = Date.now()

    for (const socket of this.ctx.getWebSockets()) {
      const attachment = this.readAttachment(socket)
      if (attachment.role === 'host') {
        this.send(socket, room.joinCode, hostLobbyView(room, players, serverTime))
      } else if (attachment.role === 'player') {
        const player = players.find((candidate) => candidate.id === attachment.playerId)
        if (player !== undefined) {
          this.send(socket, room.joinCode, playerLobbyView(room, player, players, serverTime))
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Storage helpers
  // -------------------------------------------------------------------------

  private readRoomRow(): RoomRow | null {
    if (
      this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'room'").toArray()
        .length === 0
    ) {
      return null
    }
    const rows = this.ctx.storage.sql
      .exec<RoomRow>('SELECT join_code, host_key_hash, quiz, phase FROM room WHERE id = 1')
      .toArray()
    return rows[0] ?? null
  }

  private readRoom(): RoomSnapshot | null {
    const row = this.readRoomRow()
    if (row === null) {
      return null
    }

    const quiz = parseStoredQuiz(row.quiz)
    const phase = parseGamePhase(row.phase)
    if (quiz === null || phase === null) {
      return null
    }

    return { joinCode: row.join_code, quiz, phase }
  }

  private listPlayers(): Array<PlayerRecord> {
    return this.ctx.storage.sql
      .exec<PlayerRow>(
        'SELECT id, token, nickname, nickname_key, score, joined_at FROM players ORDER BY joined_at, id',
      )
      .toArray()
      .map((row) => ({
        id: row.id,
        token: row.token,
        nickname: row.nickname,
        nicknameKey: row.nickname_key,
        score: row.score,
        joinedAt: row.joined_at,
      }))
  }

  private playerCount(): number {
    const rows = this.ctx.storage.sql
      .exec<{ count: number }>('SELECT COUNT(*) AS count FROM players')
      .toArray()
    return rows[0]?.count ?? 0
  }

  private findPlayerByToken(token: string): PlayerRecord | null {
    const rows = this.ctx.storage.sql
      .exec<PlayerRow>(
        'SELECT id, token, nickname, nickname_key, score, joined_at FROM players WHERE token = ?',
        token,
      )
      .toArray()
    return rows[0] === undefined ? null : toPlayerRecord(rows[0])
  }

  private findPlayerByNickname(nicknameKey: string): PlayerRecord | null {
    const rows = this.ctx.storage.sql
      .exec<PlayerRow>(
        'SELECT id, token, nickname, nickname_key, score, joined_at FROM players WHERE nickname_key = ?',
        nicknameKey,
      )
      .toArray()
    return rows[0] === undefined ? null : toPlayerRecord(rows[0])
  }

  // -------------------------------------------------------------------------
  // Socket helpers
  // -------------------------------------------------------------------------

  private setAttachment(ws: WebSocket, attachment: SocketAttachment): void {
    ws.serializeAttachment(attachment)
  }

  private readAttachment(ws: WebSocket): SocketAttachment {
    const value: unknown = ws.deserializeAttachment()
    if (typeof value !== 'object' || value === null) {
      return { role: 'anonymous' }
    }

    const attachment = value as { role?: unknown; playerId?: unknown }
    if (attachment.role === 'host') {
      return { role: 'host' }
    }
    if (attachment.role === 'player' && typeof attachment.playerId === 'string') {
      return { role: 'player', playerId: attachment.playerId }
    }
    return { role: 'anonymous' }
  }

  private send(ws: WebSocket, joinCode: string, view: HostView | PlayerView): void {
    ws.send(encodeServerMessage({ type: 'view', joinCode, view }))
  }

  private sendError(ws: WebSocket, code: ErrorCode, message: string): void {
    ws.send(encodeServerMessage(serverErrorMessage(code, message)))
  }
}

// ---------------------------------------------------------------------------
// Module helpers
// ---------------------------------------------------------------------------

function toPlayerRecord(row: PlayerRow): PlayerRecord {
  return {
    id: row.id,
    token: row.token,
    nickname: row.nickname,
    nicknameKey: row.nickname_key,
    score: row.score,
    joinedAt: row.joined_at,
  }
}

function parseStoredQuiz(value: string): Quiz | null {
  try {
    const decoded = Schema.decodeUnknownResult(QuizSchema)(JSON.parse(value) as unknown)
    return Result.isSuccess(decoded) ? decoded.success : null
  } catch {
    return null
  }
}

function parseGamePhase(value: string): GamePhase | null {
  const decoded = Schema.decodeUnknownResult(GamePhaseSchema)(value)
  return Result.isSuccess(decoded) ? decoded.success : null
}

function readBearerToken(header: string | null): string | null {
  if (header === null) {
    return null
  }
  const [scheme, token] = header.split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || token === undefined || token.length === 0) {
    return null
  }
  return token
}

function roomErrorResponse(status: number, code: ErrorCode, message: string): Response {
  return Response.json({ error: code, message }, { status })
}

/** A browser cannot inspect an HTTP error on upgrade. Upgrade, send a typed
 * frame, then close with an application code instead of triggering reconnects. */
function rejectedUpgrade(code: ErrorCode, message: string): Response {
  const { 0: client, 1: server } = new WebSocketPair()
  server.accept()
  terminate(server, code, message)
  return new Response(null, { status: 101, webSocket: client })
}

function terminate(ws: WebSocket, code: ErrorCode, message: string): void {
  ws.send(encodeServerMessage(serverErrorMessage(code, message)))
  ws.close(ROOM_TERMINAL_CLOSE_CODE, code)
}
