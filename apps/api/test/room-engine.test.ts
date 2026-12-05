import type { ClientMessage, Quiz, ServerMessage } from '@openquiz/shared'
import { encodeClientMessage, parseServerMessage } from '@openquiz/shared'
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, expect, it, vi } from 'vite-plus/test'
import { TEST_HOST_KEY, connect, initRoom, makeQuiz } from './helpers'

/** Check the *raw* frame too. Schema decoding alone could strip leaked extra fields. */
async function read(ws: WebSocket): Promise<ServerMessage> {
  const raw = await new Promise<string>((resolve) => {
    ws.addEventListener('message', (event) => resolve(String(event.data)), { once: true })
  })
  const result = parseServerMessage(raw)
  if (!result.ok) {
    throw new Error(result.message)
  }
  expect(JSON.parse(raw)).toEqual(result.value)
  return result.value
}

async function command(ws: WebSocket, message: ClientMessage) {
  const response = read(ws)
  ws.send(encodeClientMessage(message))
  return response
}

const hostOptions = { role: 'host', hostKey: TEST_HOST_KEY } as const
const token = (name: string) => name.repeat(16)
const advance = { type: 'host.advance' } as const
function answer(questionIndex: number, choiceIndex: number): ClientMessage {
  return { type: 'player.answer', questionIndex, choiceIndex }
}

async function game(joinCode: string, quiz = makeQuiz()) {
  expect(await initRoom(joinCode, quiz)).toEqual({ ok: true })
  const host = await connect(joinCode, hostOptions)
  expect(await command(host, { type: 'host.join' })).toMatchObject({ view: { phase: 'lobby' } })
  const sockets = new Set([host])
  const broadcast = <T>(action: () => T, recipients: Iterable<WebSocket> = sockets) => {
    const frames = Promise.all([...recipients].map(async (ws) => [ws, await read(ws)] as const))
    return Promise.all([frames, action()]).then(([entries]) => new Map(entries))
  }
  const send = (from: WebSocket, message: ClientMessage, recipients?: Iterable<WebSocket>) =>
    broadcast(() => from.send(encodeClientMessage(message)), recipients)
  return {
    host,
    sockets,
    send,
    broadcast,
    stub: env.GAME_ROOM.getByName(joinCode),
    async join(name: string) {
      const ws = await connect(joinCode)
      sockets.add(ws)
      await send(ws, { type: 'player.join', nickname: name, playerToken: token(name) })
      return ws
    },
  }
}

// Move only the server clock. Real Durable Object alarms stay parked in the
// future until runDurableObjectAlarm delivers them; no wall-clock sleeps.
function clock() {
  const start = Date.now() + 600_000
  const mock = vi.spyOn(Date, 'now').mockReturnValue(start)
  return { start, elapsed: (ms: number) => mock.mockReturnValue(start + ms) }
}

afterEach(() => {
  vi.restoreAllMocks()
})

function twoQuestions(): Quiz {
  const quiz = makeQuiz()
  const first = quiz.questions[0]
  if (first === undefined) {
    throw new Error('expected a question in the fixture')
  }
  return {
    ...quiz,
    questions: [first, { ...first, id: 'second', correctChoiceIndex: 1, timeLimitSeconds: 10 }],
  }
}

it('plays a full game, hides the answer key and pending scores, and ranks ties deterministically', async () => {
  const time = clock()
  const g = await game('302001', twoQuestions())
  // Opposite to alphabetical order: ties are not resolved by insertion order.
  const bob = await g.join('Bob')
  const ada = await g.join('Ada')
  const cleo = await g.join('Cleo')
  const question = await g.send(g.host, { type: 'host.start' })
  expect(question.get(g.host)).toMatchObject({
    view: { phase: 'question', answeredCount: 0, playerCount: 3, endsAt: time.start + 20_000 },
  })
  expect(question.get(ada)).toMatchObject({
    view: { role: 'player', answered: false, chosenChoiceIndex: null },
  })

  time.elapsed(4000)
  // WebSocket frames are ordered: Bob's next frame must acknowledge his own
  // answer, not deliver a redundant snapshot for Ada's earlier submission.
  const nextForBob = read(bob)
  const pending = await g.send(ada, answer(0, 0), [g.host, ada])
  expect(pending.get(g.host)).toMatchObject({ view: { phase: 'question', answeredCount: 1 } })
  expect(pending.get(ada)).toMatchObject({
    view: { phase: 'question', score: 0, answered: true, chosenChoiceIndex: 0 },
  })
  await g.send(bob, answer(0, 0), [g.host, bob])
  expect(await nextForBob).toMatchObject({ view: { answered: true, chosenChoiceIndex: 0 } })
  const reveal = await g.send(cleo, answer(0, 2))
  const tied = [
    { nickname: 'Ada', score: 900, rank: 1 },
    { nickname: 'Bob', score: 900, rank: 1 },
    { nickname: 'Cleo', score: 0, rank: 3 },
  ]
  expect(reveal.get(g.host)).toMatchObject({
    view: {
      phase: 'reveal',
      choiceCounts: [2, 0, 1],
      correctChoiceIndex: 0,
      answeredCount: 3,
      leaderboard: tied,
    },
  })
  expect(reveal.get(ada)).toMatchObject({
    view: { wasCorrect: true, score: 900, pointsAwarded: 900, rank: 1 },
  })
  expect(reveal.get(cleo)).toMatchObject({
    view: { wasCorrect: false, score: 0, pointsAwarded: 0, rank: 3 },
  })
  // A reveal keeps the room for another idle window instead of parking the alarm.
  expect(await runDurableObjectAlarm(g.stub)).toBe(true)
  expect(await g.stub.getStatus()).toMatchObject({ phase: 'reveal' })
  expect((await g.send(g.host, advance)).get(bob)).toMatchObject({
    view: { phase: 'leaderboard', questionNumber: 1, isLastQuestion: false, leaderboard: tied },
  })
  expect((await g.send(g.host, advance)).get(ada)).toMatchObject({
    view: {
      phase: 'question',
      question: { index: 1, number: 2 },
      answered: false,
      score: 900,
      endsAt: time.start + 14_000,
    },
  })
  time.elapsed(5000)
  await g.send(cleo, answer(1, 1), [g.host, cleo])
  await g.send(ada, answer(1, 0), [g.host, ada])
  time.elapsed(6000)
  const finalBoard = [
    { nickname: 'Bob', score: 1800, rank: 1 },
    { nickname: 'Cleo', score: 950, rank: 2 },
    { nickname: 'Ada', score: 900, rank: 3 },
  ]
  expect((await g.send(bob, answer(1, 1))).get(cleo)).toMatchObject({
    view: { phase: 'reveal', pointsAwarded: 950, rank: 2, leaderboard: finalBoard },
  })
  expect((await g.send(g.host, advance)).get(g.host)).toMatchObject({
    view: { phase: 'leaderboard', questionNumber: 2, isLastQuestion: true },
  })
  const final = await g.send(g.host, advance)
  expect(final.get(g.host)).toMatchObject({
    view: { phase: 'final', playerCount: 3, leaderboard: finalBoard },
  })
  expect(final.get(ada)).toMatchObject({
    view: { phase: 'final', score: 900, rank: 3, leaderboard: finalBoard },
  })
  expect(await g.stub.getStatus()).toMatchObject({
    phase: 'final',
    canJoin: false,
    joinBlockedReason: 'game_finished',
  })
})

it('restores sockets, a pending answer and the absolute deadline across eviction and reconnects', async () => {
  const code = '302002'
  const time = clock()
  const g = await game(code)
  const ada = await g.join('Ada')
  const bob = await g.join('Bob')
  const cleo = await g.join('Cleo')
  await g.send(g.host, { type: 'host.start' })
  time.elapsed(6000)
  const answered = (await g.send(ada, answer(0, 0), [g.host, ada])).get(ada)
  if (answered?.type !== 'view' || answered.view.role !== 'player') {
    throw new Error('expected a player view')
  }
  const deadline = time.start + 20_000
  expect(await runInDurableObject(g.stub, (_r, ctx) => ctx.storage.getAlarm())).toBe(deadline)
  await evictDurableObject(g.stub)
  time.elapsed(8000)
  // The original hibernated host and player remain usable after a cold construction.
  expect(await command(g.host, { type: 'host.join' })).toMatchObject({
    view: { phase: 'question', answeredCount: 1, endsAt: deadline, serverTime: time.start + 8000 },
  })
  expect(await command(ada, answer(0, 1))).toMatchObject({
    type: 'error',
    code: 'answer_already_submitted',
  })

  g.sockets.delete(ada)
  ada.close()
  g.sockets.delete(g.host)
  g.host.close()
  g.sockets.delete(bob)
  bob.close()
  // Cleo is still connected and unanswered, so these disconnects do not end the round.
  const host = await connect(code, hostOptions)
  g.sockets.add(host)
  expect(await command(host, { type: 'host.join' })).toMatchObject({
    view: { phase: 'question', answeredCount: 1, endsAt: deadline },
  })
  const adaAgain = await connect(code)
  g.sockets.add(adaAgain)
  expect(
    await command(adaAgain, { type: 'player.rejoin', playerToken: token('Ada') }),
  ).toMatchObject({
    view: {
      playerId: answered.view.playerId,
      score: 0,
      chosenChoiceIndex: 0,
      answered: true,
      endsAt: deadline,
    },
  })
  const bobAgain = await connect(code)
  g.sockets.add(bobAgain)
  expect(
    await command(bobAgain, { type: 'player.rejoin', playerToken: token('Bob') }),
  ).toMatchObject({ view: { answered: false, chosenChoiceIndex: null, endsAt: deadline } })
  await g.send(bobAgain, answer(0, 0), [host, bobAgain])
  // Even if an old alarm is delivered early, it rearms the persisted deadline.
  expect(await runDurableObjectAlarm(g.stub)).toBe(true)
  expect(await runInDurableObject(g.stub, (_r, ctx) => ctx.storage.getAlarm())).toBe(deadline)
  time.elapsed(20_000)
  const expired = await g.broadcast(() => runDurableObjectAlarm(g.stub))
  expect(expired.get(host)).toMatchObject({
    view: { phase: 'reveal', choiceCounts: [2, 0, 0], answeredCount: 2, playerCount: 3 },
  })
  expect(expired.get(adaAgain)).toMatchObject({ view: { rank: 1, score: 850 } })
  expect(expired.get(bobAgain)).toMatchObject({ view: { rank: 2, score: 800 } })
  expect(expired.get(cleo)).toMatchObject({
    view: { rank: 3, score: 0, chosenChoiceIndex: null, wasCorrect: false, pointsAwarded: 0 },
  })
  // The reveal keeps the room alive for another idle window.
  expect(await runDurableObjectAlarm(g.stub)).toBe(true)
  expect(await g.stub.getStatus()).toMatchObject({ phase: 'reveal' })
})

it('enforces the phase, question, choice, unique answer, host role and half-open time window', async () => {
  const time = clock()
  const code = '302003'
  const g = await game(code)
  const ada = await g.join('Ada')
  const bob = await g.join('Bob')
  expect(await command(ada, answer(0, 0))).toMatchObject({ code: 'wrong_phase' })
  expect(await command(ada, { type: 'host.end' })).toMatchObject({ code: 'unauthorized' })
  await g.send(g.host, { type: 'host.start' })
  expect(await command(ada, answer(1, 0))).toMatchObject({ code: 'wrong_question' })
  expect(await command(ada, answer(0, 3))).toMatchObject({ code: 'invalid_message' })
  // Includes an otherwise valid command that is over budget only in UTF-8 bytes.
  for (const raw of [
    '{',
    'x'.repeat(4097),
    JSON.stringify({ ...answer(0, 0), junk: '😄'.repeat(1024) }),
    new Uint8Array([1]),
  ]) {
    const error = read(ada)
    ada.send(raw)
    expect(await error).toMatchObject({ code: 'invalid_message' })
  }
  time.elapsed(19_999)
  await g.send(ada, answer(0, 0), [g.host, ada])
  expect(await command(ada, answer(0, 1))).toMatchObject({ code: 'answer_already_submitted' })
  time.elapsed(20_000)
  // Late before the runtime has invoked alarm(): reject the frame, then reveal.
  const error = read(bob)
  const hostReveal = read(g.host)
  bob.send(encodeClientMessage(answer(0, 0)))
  expect(await error).toMatchObject({ code: 'question_closed' })
  expect(await hostReveal).toMatchObject({
    view: {
      phase: 'reveal',
      answeredCount: 1,
      leaderboard: [
        { nickname: 'Ada', score: 500 },
        { nickname: 'Bob', score: 0 },
      ],
    },
  })
})

it('retains disconnected seats, but reveals as soon as all remaining connected players answered', async () => {
  const g = await game('302004')
  const ada = await g.join('Ada')
  const bob = await g.join('Bob')
  await g.send(g.host, { type: 'host.start' })
  await g.send(ada, answer(0, 1), [g.host, ada])
  g.sockets.delete(bob)
  const reveal = await g.broadcast(() => bob.close())
  expect(reveal.get(g.host)).toMatchObject({
    view: {
      phase: 'reveal',
      playerCount: 2,
      answeredCount: 1,
      leaderboard: [
        { nickname: 'Ada', rank: 1 },
        { nickname: 'Bob', rank: 1 },
      ],
    },
  })
  expect(await g.stub.getStatus()).toMatchObject({ playerCount: 2 })
})

it('ends early, retains a read-only final across reconnects, then releases the code and all storage', async () => {
  const code = '302005'
  const time = clock()
  const g = await game(code)
  const ada = await g.join('Ada')
  await g.join('Bob')
  await g.send(g.host, { type: 'host.start' })
  time.elapsed(2000)
  await g.send(ada, answer(0, 0), [g.host, ada])
  const final = await g.send(g.host, { type: 'host.end' })
  expect(final.get(ada)).toMatchObject({ view: { phase: 'final', rank: 1, score: 950 } })
  expect(await command(ada, answer(0, 0))).toMatchObject({ code: 'game_finished' })
  expect(await command(g.host, advance)).toMatchObject({ code: 'game_finished' })
  expect(await initRoom(code)).toEqual({ ok: false, code: 'game_already_live' })
  const stranger = await connect(code)
  expect(
    await command(stranger, { type: 'player.join', nickname: 'Cleo', playerToken: token('Cleo') }),
  ).toMatchObject({ code: 'game_finished' })
  const known = await connect(code)
  g.sockets.add(known)
  expect(
    await command(known, { type: 'player.join', nickname: 'Ada', playerToken: token('Ada') }),
  ).toMatchObject({ view: { phase: 'final', score: 950 } })
  await evictDurableObject(g.stub)
  const retention = 24 * 60 * 60 * 1000
  expect(await runInDurableObject(g.stub, (_r, ctx) => ctx.storage.getAlarm())).toBe(
    time.start + 2000 + retention,
  )
  time.elapsed(2000 + retention)
  const closed = new Promise<CloseEvent>((resolve) => {
    g.host.addEventListener('close', resolve, { once: true })
  })
  const expired = await g.broadcast(() => runDurableObjectAlarm(g.stub))
  expect(expired.get(g.host)).toMatchObject({ type: 'error', code: 'game_finished' })
  expect(await closed).toMatchObject({ reason: 'game_finished' })
  expect(await g.stub.getStatus()).toBeNull()
  expect(await runDurableObjectAlarm(g.stub)).toBe(false)
  expect(
    await runInDurableObject(g.stub, (_r, ctx) =>
      ctx.storage.sql
        .exec(
          "SELECT name FROM sqlite_master WHERE name IN ('room','players','answers','progress','expiry')",
        )
        .toArray(),
    ),
  ).toEqual([])
  expect(await initRoom(code)).toEqual({ ok: true })
  expect(await g.stub.getStatus()).toMatchObject({ phase: 'lobby', playerCount: 0 })
  const oldSeat = await connect(code)
  expect(
    await command(oldSeat, { type: 'player.rejoin', playerToken: token('Ada') }),
  ).toMatchObject({ code: 'player_unknown' })
})

it('admits new seats in question, reveal and leaderboard without a fresh clock or retroactive points', async () => {
  const code = '302007'
  const time = clock()
  const g = await game(code, twoQuestions())
  const ada = await g.join('Ada')
  const bob = await g.join('Bob')
  const lateJoin = async (name: string, inQuestion = false) => {
    const ws = await connect(code)
    g.sockets.add(ws)
    const views = await g.send(
      ws,
      {
        type: 'player.join',
        nickname: name,
        playerToken: token(name),
      },
      inQuestion ? [g.host, ws] : g.sockets,
    )
    return { ws, host: views.get(g.host), player: views.get(ws) }
  }
  await g.send(g.host, { type: 'host.start' })
  await g.send(ada, answer(0, 0), [g.host, ada])
  time.elapsed(5000)
  const mid = await lateJoin('Mid', true)
  expect(mid.host).toMatchObject({ view: { phase: 'question', playerCount: 3, answeredCount: 1 } })
  expect(mid.player).toMatchObject({
    view: { answered: false, score: 0, endsAt: time.start + 20_000, serverTime: time.start + 5000 },
  })
  if (mid.player?.type !== 'view' || mid.player.view.role !== 'player') {
    throw new Error('expected a late-joining player')
  }
  const midId = mid.player.view.playerId
  g.sockets.delete(mid.ws)
  mid.ws.close()
  const midAgain = await connect(code)
  g.sockets.add(midAgain)
  const restored = await command(midAgain, { type: 'player.rejoin', playerToken: token('Mid') })
  expect(restored).toMatchObject({
    view: { playerId: midId, endsAt: time.start + 20_000 },
  })
  // Both original players have answered; the connected latecomer holds the round open.
  expect((await g.send(bob, answer(0, 1), [g.host, bob])).get(g.host)).toMatchObject({
    view: { phase: 'question', playerCount: 3, answeredCount: 2 },
  })
  time.elapsed(10_000)
  const reveal = await g.send(midAgain, answer(0, 0))
  expect(reveal.get(midAgain)).toMatchObject({ view: { phase: 'reveal', score: 750, rank: 2 } })
  expect(reveal.get(bob)).toMatchObject({
    view: { chosenChoiceIndex: 1, wasCorrect: false, pointsAwarded: 0 },
  })
  const after = await lateJoin('After')
  expect(after.host).toMatchObject({
    view: { phase: 'reveal', playerCount: 4, answeredCount: 3, choiceCounts: [2, 1, 0] },
  })
  expect(after.player).toMatchObject({
    view: {
      phase: 'reveal',
      chosenChoiceIndex: null,
      wasCorrect: false,
      pointsAwarded: 0,
      score: 0,
      rank: 3,
    },
  })
  await g.send(g.host, advance)
  const last = await lateJoin('Last')
  const leaderboard = [
    { nickname: 'Ada', rank: 1 },
    { nickname: 'Mid', rank: 2 },
    { nickname: 'After', rank: 3 },
    { nickname: 'Bob', rank: 3 },
    { nickname: 'Last', rank: 3 },
  ]
  expect(last.host).toMatchObject({ view: { phase: 'leaderboard', leaderboard } })
  expect(last.player).toMatchObject({
    view: { phase: 'leaderboard', rank: 3, score: 0, leaderboard },
  })
  await g.send(g.host, advance)
  await g.send(after.ws, answer(1, 1), [g.host, after.ws])
  await g.send(last.ws, answer(1, 1), [g.host, last.ws])
  const final = await g.send(g.host, { type: 'host.end' })
  expect(final.get(last.ws)).toMatchObject({
    view: { phase: 'final', playerCount: 5, score: 1000, rank: 1 },
  })
  expect(final.get(after.ws)).toMatchObject({
    view: { phase: 'final', playerCount: 5, score: 1000, rank: 1 },
  })
})

it('ignores a host advance from before the alarm, and a stale advance from another question', async () => {
  const time = clock()
  const g = await game('302008', twoQuestions())
  const ada = await g.join('Ada')
  await g.send(g.host, { type: 'host.start' })
  const click = { type: 'host.advance', expected: { phase: 'question', questionIndex: 0 } } as const
  time.elapsed(20_000)
  const expired = await g.broadcast(() => runDurableObjectAlarm(g.stub))
  expect(expired.get(ada)).toMatchObject({ view: { phase: 'reveal' } })
  expect(await command(g.host, click)).toMatchObject({
    view: { phase: 'reveal', question: { index: 0 } },
  })
  await g.send(g.host, { type: 'host.advance', expected: { phase: 'reveal', questionIndex: 0 } })
  await g.send(g.host, {
    type: 'host.advance',
    expected: { phase: 'leaderboard', questionIndex: 0 },
  })
  expect(await command(g.host, click)).toMatchObject({
    view: { phase: 'question', question: { index: 1 } },
  })
  expect(
    (
      await g.send(g.host, {
        type: 'host.advance',
        expected: { phase: 'question', questionIndex: 1 },
      })
    ).get(ada),
  ).toMatchObject({ view: { phase: 'reveal', question: { index: 1 } } })
})

it('updates every host and answering tab but not other phones until the phase changes', async () => {
  const code = '302009'
  const g = await game(code)
  const ada = await g.join('Ada')
  const bob = await g.join('Bob')
  const tab = await connect(code)
  const screen = await connect(code, hostOptions)
  await command(tab, { type: 'player.rejoin', playerToken: token('Ada') })
  await command(screen, { type: 'host.join' })
  g.sockets.add(tab)
  g.sockets.add(screen)
  const everyoneSaw = (frames: Map<WebSocket, ServerMessage>, phase: string) => {
    for (const ws of g.sockets) {
      expect(frames.get(ws)).toMatchObject({ view: { phase } })
    }
  }
  everyoneSaw(await g.send(g.host, { type: 'host.start' }), 'question')
  const bobsNext = read(bob)
  const update = await g.send(ada, answer(0, 0), [ada, tab, screen, g.host])
  for (const ws of [ada, tab]) {
    expect(update.get(ws)).toMatchObject({ view: { phase: 'question', answered: true } })
  }
  for (const ws of [g.host, screen]) {
    expect(update.get(ws)).toMatchObject({ view: { phase: 'question', answeredCount: 1 } })
  }
  everyoneSaw(await g.send(bob, answer(0, 0)), 'reveal')
  expect(await bobsNext).toMatchObject({ view: { phase: 'reveal' } })
  everyoneSaw(await g.send(g.host, advance), 'leaderboard')
  everyoneSaw(await g.send(g.host, advance), 'final')
})
