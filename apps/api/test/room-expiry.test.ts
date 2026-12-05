import { ROOM_RETENTION_MS } from '@openquiz/shared'
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, expect, it, vi } from 'vite-plus/test'
import { TEST_HOST_KEY, connect, fetchApp, initRoom, nextMessage } from './helpers'

const DAY = 24 * 60 * 60 * 1000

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

const stubFor = (joinCode: string) => env.GAME_ROOM.getByName(joinCode)
const alarmFor = (joinCode: string) =>
  runInDurableObject(stubFor(joinCode), (_room, ctx) => ctx.storage.getAlarm())

it('releases the join code of a room nobody opened', async () => {
  const time = clock()
  const code = '303001'
  expect(ROOM_RETENTION_MS).toBe(DAY)
  expect(await initRoom(code)).toEqual({ ok: true })
  // Creating the room already schedules its release.
  expect(await alarmFor(code)).toBe(time.start + ROOM_RETENTION_MS)
  expect((await fetchApp(`/games/${code}`)).status).toBe(200)

  // One millisecond early, the alarm must not release a live room.
  time.elapsed(ROOM_RETENTION_MS - 1)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toMatchObject({ phase: 'lobby' })
  expect(await alarmFor(code)).toBe(time.start + ROOM_RETENTION_MS)

  time.elapsed(ROOM_RETENTION_MS)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toBeNull()
  expect((await fetchApp(`/games/${code}`)).status).toBe(404)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(false)
  expect(
    await runInDurableObject(stubFor(code), (_room, ctx) =>
      ctx.storage.sql
        .exec(
          "SELECT name FROM sqlite_master WHERE name IN ('room','players','answers','progress','expiry')",
        )
        .toArray(),
    ),
  ).toEqual([])

  // The freed code can host a new game and the old seats are gone.
  expect(await initRoom(code)).toEqual({ ok: true })
  expect(await stubFor(code).getStatus()).toMatchObject({ phase: 'lobby', playerCount: 0 })
})

it('reveals an abandoned question at its deadline, then releases the room', async () => {
  const time = clock()
  const code = '303002'
  await initRoom(code)
  const host = await connect(code, { role: 'host', hostKey: TEST_HOST_KEY })
  host.send(JSON.stringify({ type: 'host.start' }))
  expect(await nextMessage(host)).toMatchObject({ view: { phase: 'question' } })

  // The question deadline is earlier than the idle window, so it is the next wakeup.
  expect(await alarmFor(code)).toBe(time.start + 20_000)
  time.elapsed(19_999)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toMatchObject({ phase: 'question' })
  expect(await alarmFor(code)).toBe(time.start + 20_000)

  // At the deadline the round reveals; the room is not released yet.
  time.elapsed(20_000)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toMatchObject({ phase: 'reveal' })
  const revealExpiry = time.start + 20_000 + ROOM_RETENTION_MS
  expect(await alarmFor(code)).toBe(revealExpiry)

  time.elapsed(20_000 + ROOM_RETENTION_MS)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toBeNull()
})

it('extends the idle window on host and player activity', async () => {
  const time = clock()
  const code = '303003'
  await initRoom(code)
  const later = 23 * 60 * 60 * 1000
  time.elapsed(later)

  const player = await connect(code)
  player.send(JSON.stringify({ type: 'player.join', nickname: 'Ada', playerToken: 'a'.repeat(64) }))
  expect((await nextMessage(player)).type).toBe('view')
  const extended = time.start + later + ROOM_RETENTION_MS
  expect(await alarmFor(code)).toBe(extended)

  // The original window would have closed here; the room must survive it.
  time.elapsed(ROOM_RETENTION_MS)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toMatchObject({ phase: 'lobby' })
  expect(await alarmFor(code)).toBe(extended)

  time.elapsed(later + ROOM_RETENTION_MS)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toBeNull()
})

it('keeps the release schedule across eviction and restart', async () => {
  const time = clock()
  const code = '303004'
  await initRoom(code)
  await evictDurableObject(stubFor(code))
  expect(await alarmFor(code)).toBe(time.start + ROOM_RETENTION_MS)

  time.elapsed(ROOM_RETENTION_MS)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toBeNull()
})

it('adopts a room stored before expiry existed instead of crashing', async () => {
  const time = clock()
  const code = '303005'
  await initRoom(code)
  // Simulate a room written by an older build: no expiry row and no alarm.
  await runInDurableObject(stubFor(code), async (_room, ctx) => {
    ctx.storage.sql.exec('DELETE FROM expiry')
    await ctx.storage.deleteAlarm()
  })
  await evictDurableObject(stubFor(code))

  expect(await stubFor(code).getStatus()).toMatchObject({ phase: 'lobby', canJoin: true })
  expect(await alarmFor(code)).toBe(time.start + ROOM_RETENTION_MS)
  time.elapsed(ROOM_RETENTION_MS)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toBeNull()
})

it('starts the clock for a legacy room when a join-code collision wakes it', async () => {
  const time = clock()
  const code = '303007'
  await initRoom(code)
  // A room written by an older build: no expiry row and no alarm, and its host
  // never opened the lobby, so only the allocator can ever touch it again.
  await runInDurableObject(stubFor(code), async (_room, ctx) => {
    ctx.storage.sql.exec('DELETE FROM expiry')
    await ctx.storage.deleteAlarm()
  })
  await evictDurableObject(stubFor(code))

  // `POST /games` picked this code by chance, was turned away and moved on.
  expect(await initRoom(code)).toEqual({ ok: false, code: 'game_already_live' })
  expect(await alarmFor(code)).toBe(time.start + ROOM_RETENTION_MS)

  time.elapsed(ROOM_RETENTION_MS)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toBeNull()
  expect(await initRoom(code)).toEqual({ ok: true })
})

it('keeps the finished-game window when the room reaches final', async () => {
  const time = clock()
  const code = '303006'
  await initRoom(code)
  const host = await connect(code, { role: 'host', hostKey: TEST_HOST_KEY })
  host.send(JSON.stringify({ type: 'host.end' }))
  expect(await nextMessage(host)).toMatchObject({ view: { phase: 'final' } })

  expect(await alarmFor(code)).toBe(time.start + DAY)
  time.elapsed(DAY)
  expect(await runDurableObjectAlarm(stubFor(code))).toBe(true)
  expect(await stubFor(code).getStatus()).toBeNull()
})
