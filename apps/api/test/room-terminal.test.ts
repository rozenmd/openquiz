/// <reference types="@cloudflare/vitest-plugin/types" />
import { ROOM_TERMINAL_CLOSE_CODE } from '@openquiz/shared'
import { runInDurableObject } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { expect, it } from 'vite-plus/test'
import { connect, initRoom, nextMessage } from './helpers'

it('upgrades fatal connections so browsers receive the typed error and terminal close', async () => {
  const joinCode = '301000'
  const unknown = '301001'
  await initRoom(joinCode)
  for (const { code, socket } of [
    { code: 'game_not_found', socket: () => connect(unknown) },
    { code: 'forbidden', socket: () => connect(joinCode, { role: 'host', hostKey: 'wrong' }) },
    { code: 'forbidden', socket: () => connect(joinCode, { role: 'host' }) },
  ]) {
    const ws = await socket()
    const closed = new Promise<CloseEvent>((resolve) => {
      ws.addEventListener('close', resolve, { once: true })
    })
    expect(await nextMessage(ws)).toMatchObject({ type: 'error', code })
    expect(await closed).toMatchObject({ code: ROOM_TERMINAL_CLOSE_CODE, reason: code })
  }
  // Probing an unused join code must not cause persistent room allocations.
  const stub = env.GAME_ROOM.getByName(unknown)
  expect(
    await runInDurableObject(stub, (_room, ctx) =>
      ctx.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%'")
        .toArray(),
    ),
  ).toEqual([])
})
