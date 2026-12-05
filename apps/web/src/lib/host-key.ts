import { HOST_KEY_REGEX, generateHostKey } from '@openquiz/shared'

/**
 * The host key is an opaque secret kept in an httpOnly cookie on the web
 * origin. It is read by server functions and by the WebSocket proxy, sent to
 * the API as `Authorization: Bearer`, and never exposed to browser JavaScript.
 */
export const HOST_KEY_COOKIE = 'openquiz_host_key'

export function isValidHostKey(value: string | undefined): value is string {
  return value !== undefined && HOST_KEY_REGEX.test(value)
}

export function createHostKey(): string {
  return generateHostKey()
}

/** Parses the host key out of a raw `Cookie` request header. */
export function readHostKeyCookie(cookieHeader: string | null): string | undefined {
  if (cookieHeader === null) {
    return undefined
  }
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1) {
      continue
    }
    if (part.slice(0, separator).trim() !== HOST_KEY_COOKIE) {
      continue
    }
    const value = decodeURIComponent(part.slice(separator + 1).trim())
    return isValidHostKey(value) ? value : undefined
  }
  return undefined
}
