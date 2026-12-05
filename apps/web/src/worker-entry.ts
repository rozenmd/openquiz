import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import { createServerEntry } from '@tanstack/react-start/server-entry'
import { env } from 'cloudflare:workers'
import { readHostKeyCookie } from './lib/host-key'

/**
 * Web Worker entry. Everything goes to TanStack Start except a room's
 * WebSocket upgrade, which is proxied to the API Worker so the browser can
 * use a same-origin `wss://` URL and the httpOnly host key cookie stays on the
 * server. In development the proxy calls the API dev server on :8787; in
 * production it uses the `API` service binding.
 */

const handleStartRequest = createStartHandler(defaultStreamHandler)

const DEV_API_ORIGIN = 'http://localhost:8787'
const API_ORIGIN = 'https://openquiz-api'
const ROOM_SOCKET_PATH = /^\/rooms\/[^/]+\/ws$/

function isRoomSocketRequest(request: Request): boolean {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return false
  }
  return ROOM_SOCKET_PATH.test(new URL(request.url).pathname)
}

async function proxyRoomSocket(request: Request): Promise<Response> {
  const incoming = new URL(request.url)
  const target = new URL(
    `${incoming.pathname}${incoming.search}`,
    import.meta.env.DEV ? DEV_API_ORIGIN : API_ORIGIN,
  )

  const headers = new Headers(request.headers)
  // Keep the web origin's cookies to ourselves; only the host key travels.
  headers.delete('cookie')
  const hostKey = readHostKeyCookie(request.headers.get('cookie'))
  if (hostKey !== undefined) {
    headers.set('Authorization', `Bearer ${hostKey}`)
  }

  const proxied = new Request(target, { method: 'GET', headers })
  return import.meta.env.DEV ? fetch(proxied) : env.API.fetch(proxied)
}

export default createServerEntry({
  fetch(request: Request) {
    if (isRoomSocketRequest(request)) {
      return proxyRoomSocket(request)
    }
    return handleStartRequest(request)
  },
})
