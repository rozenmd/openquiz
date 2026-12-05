import { getCookie, setCookie } from '@tanstack/react-start/server'
import { createHostKey, HOST_KEY_COOKIE, isValidHostKey } from '../lib/host-key'

/**
 * Reads the host key cookie, creating it on first use. Server functions call
 * this; the value is forwarded to the API as a bearer credential and never
 * reaches browser JavaScript.
 */
export function hostKeyForRequest(): string {
  const existing = getCookie(HOST_KEY_COOKIE)
  if (isValidHostKey(existing)) {
    return existing
  }

  const hostKey = createHostKey()
  setCookie(HOST_KEY_COOKIE, hostKey, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: !import.meta.env.DEV,
    maxAge: 60 * 60 * 24 * 365,
  })
  return hostKey
}
