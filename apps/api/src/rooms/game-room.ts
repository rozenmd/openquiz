import { DurableObject } from 'cloudflare:workers'

/** Probe: accepts a WebSocket and echoes the first message. */
export class GameRoom extends DurableObject {
  override async fetch(request: Request): Promise<Response> {
    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server)
    server.send(JSON.stringify({ type: 'hello' }))
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    ws.send(typeof message === 'string' ? message : 'binary')
  }

  ping(): string {
    return 'pong'
  }
}
