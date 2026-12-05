import { getCookie, setCookie } from '@tanstack/react-start/server'
import { createHostKey, HOST_KEY_COOKIE, isValidHostKey } from '../lib/host-key'

/** The host key cookie is renewed on every use, so it slides with the host. */
const HOST_KEY_MAX_AGE_SECONDS = 60 * 60 * 24 * 365

/**
 * Reads the host key cookie, creating it on first use and re-issuing it on every
 * server-function request so an active host never loses their quiz library to
 * the first year running out. The value never changes: a key is a host's only
 * identity, so rotating it would orphan everything they own.
 *
 * Only server functions call this, which is what keeps the renewal off cacheable
 * asset responses and off the room WebSocket proxy in `worker-entry.ts`.
 */
export function hostKeyForRequest(): string {
  const existing = getCookie(HOST_KEY_COOKIE)
  const hostKey = isValidHostKey(existing) ? existing : createHostKey()
  setCookie(HOST_KEY_COOKIE, hostKey, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: !import.meta.env.DEV,
    maxAge: HOST_KEY_MAX_AGE_SECONDS,
  })
  return hostKey
}
