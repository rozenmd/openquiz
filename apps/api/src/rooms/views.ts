import type { HostView, PlayerView, QuestionView } from '@openquiz/shared'
import { MAX_PLAYERS_PER_ROOM } from '@openquiz/shared'
import type { PlayerRecord, RoomSnapshot } from './types'
import { questionAt } from './types'

type Views = { host: HostView; player: (player: PlayerRecord) => PlayerView }

function identity(player: PlayerRecord) {
  return {
    role: 'player' as const,
    playerId: player.id,
    playerToken: player.token,
    nickname: player.nickname,
    score: player.score,
  }
}

/** Build all public projections once per broadcast; only the private fields vary per seat. */
export function buildViews(
  room: RoomSnapshot,
  players: ReadonlyArray<PlayerRecord>,
  serverTime: number,
): Views {
  const base = {
    joinCode: room.joinCode,
    quizTitle: room.quiz.title,
    questionCount: room.quiz.questions.length,
    serverTime,
  }
  const phase = room.phase
  if (phase === 'lobby') {
    const lobby = {
      ...base,
      phase,
      players: players.map((p) => ({ playerId: p.id, nickname: p.nickname })),
      maxPlayers: MAX_PLAYERS_PER_ROOM,
    }
    return { host: { ...lobby, role: 'host' }, player: (p) => ({ ...lobby, ...identity(p) }) }
  }
  const stored = questionAt(room)
  // Whitelist the wire fields. Never spread a quiz question (it contains the key).
  const question: QuestionView = {
    index: room.questionIndex,
    number: room.questionIndex + 1,
    text: stored.text,
    choices: stored.choices,
    timeLimitSeconds: stored.timeLimitSeconds,
  }
  const answeredCount = players.filter((p) => p.chosenChoiceIndex !== null).length
  const playerCount = players.length
  if (phase === 'question') {
    const active = { ...base, phase, question, endsAt: room.deadline }
    return {
      host: { ...active, role: 'host', answeredCount, playerCount },
      player: (p) => ({
        ...active,
        ...identity(p),
        answered: p.chosenChoiceIndex !== null,
        chosenChoiceIndex: p.chosenChoiceIndex,
      }),
    }
  }
  const leaderboard = players.map((p) => ({
    playerId: p.id,
    nickname: p.nickname,
    score: p.score,
    rank: p.rank,
  }))
  if (phase === 'reveal') {
    const correctChoiceIndex = stored.correctChoiceIndex
    const choiceCounts = stored.choices.map(
      (choice) => players.filter((p) => p.chosenChoiceIndex === choice.index).length,
    )
    const reveal = { ...base, phase, question, correctChoiceIndex, choiceCounts, leaderboard }
    return {
      host: { ...reveal, role: 'host', answeredCount, playerCount },
      player: (p) => ({
        ...reveal,
        ...identity(p),
        chosenChoiceIndex: p.chosenChoiceIndex,
        wasCorrect: p.chosenChoiceIndex === correctChoiceIndex,
        pointsAwarded: p.pointsAwarded,
        rank: p.rank,
      }),
    }
  }
  if (phase === 'leaderboard') {
    const board = {
      ...base,
      phase,
      leaderboard,
      questionNumber: question.number,
      isLastQuestion: question.number === base.questionCount,
    }
    return {
      host: { ...board, role: 'host' },
      player: (p) => ({ ...board, ...identity(p), rank: p.rank }),
    }
  }
  const final = { ...base, phase, leaderboard, playerCount }
  return {
    host: { ...final, role: 'host' },
    player: (p) => ({ ...final, ...identity(p), rank: p.rank }),
  }
}
