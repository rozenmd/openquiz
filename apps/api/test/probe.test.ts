import { env, exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vite-plus/test'

function nextMessage(socket: WebSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    socket.addEventListener('message', (event) => resolve(String(event.data)), { once: true })
    socket.addEventListener('error', () => reject(new Error('socket error')), { once: true })
  })
}

describe('workers runtime', () => {
  it('runs inside workerd', () => {
    expect(navigator.userAgent).toContain('Cloudflare-Workers')
    expect(typeof WebSocketPair).toBe('function')
    expect(env.GAME_ROOM).toBeDefined()
  })

  it('answers an RPC call on a Durable Object', async () => {
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('probe'))
    const result = await (stub as unknown as { ping(): Promise<string> }).ping()
    expect(result).toBe('pong')
  })

  it('upgrades to a WebSocket through the Worker default export', async () => {
    const response = await exports.default.fetch('https://openquiz.test/rooms/123456/ws', {
      headers: { Upgrade: 'websocket' },
    })

    expect(response.status).toBe(101)
    const socket = response.webSocket
    expect(socket).toBeDefined()
    if (!socket) {
      return
    }
    socket.accept()
    expect(await nextMessage(socket)).toBe(JSON.stringify({ type: 'hello' }))
    socket.send('hi')
    expect(await nextMessage(socket)).toBe('hi')
  })
})
