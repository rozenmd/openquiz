import type { HostLobbyView, PlayerLobbyView } from '@openquiz/shared'
import { MAX_PLAYERS_PER_ROOM } from '@openquiz/shared'
import type { PlayerRecord, RoomSnapshot } from './types'

/**
 * Lobby views for both roles. Worker C adds the question/reveal/leaderboard/
 * final builders next to these; keep view construction pure and shared by the
 * broadcast path so every client sees the same state.
 */

function roster(players: ReadonlyArray<PlayerRecord>) {
  return players.map((player) => ({ playerId: player.id, nickname: player.nickname }))
}

export function hostLobbyView(
  room: RoomSnapshot,
  players: ReadonlyArray<PlayerRecord>,
  serverTime: number,
): HostLobbyView {
  return {
    role: 'host',
    phase: 'lobby',
    joinCode: room.joinCode,
    serverTime,
    quizTitle: room.quiz.title,
    questionCount: room.quiz.questions.length,
    players: roster(players),
    maxPlayers: MAX_PLAYERS_PER_ROOM,
  }
}

export function playerLobbyView(
  room: RoomSnapshot,
  player: PlayerRecord,
  players: ReadonlyArray<PlayerRecord>,
  serverTime: number,
): PlayerLobbyView {
  return {
    role: 'player',
    phase: 'lobby',
    joinCode: room.joinCode,
    serverTime,
    quizTitle: room.quiz.title,
    questionCount: room.quiz.questions.length,
    playerId: player.id,
    nickname: player.nickname,
    playerToken: player.token,
    score: player.score,
    players: roster(players),
    maxPlayers: MAX_PLAYERS_PER_ROOM,
  }
}
