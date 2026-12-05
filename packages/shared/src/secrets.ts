import { HOST_KEY_BYTES, JOIN_CODE_LENGTH, PLAYER_TOKEN_BYTES } from './limits'

/**
 * Opaque secrets and the host identity derived from them.
 *
 * The host key is a random secret the web Worker stores in an httpOnly cookie.
 * The quiz library Durable Object id and the room's host check both use
 * `hashHostKey(hostKey)` rather than the key itself, so a storage dump does not
 * leak usable credentials.
 */

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length))
}

function toHex(bytes: Uint8Array): string {
  let hex = ''
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}

/** 32 random bytes, hex encoded (64 characters). */
export function generateHostKey(): string {
  return toHex(randomBytes(HOST_KEY_BYTES))
}

/** 32 random bytes, hex encoded; handed to a player so a reload can rejoin. */
export function generatePlayerToken(): string {
  return toHex(randomBytes(PLAYER_TOKEN_BYTES))
}

/** A 6-digit join code, leading zeros allowed. */
export function generateJoinCode(): string {
  const bytes = randomBytes(JOIN_CODE_LENGTH)
  let code = ''
  for (const byte of bytes) {
    code += String(byte % 10)
  }
  return code
}

/** Lowercase hex SHA-256 of the host key, used as the Durable Object id name. */
export async function hashHostKey(hostKey: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(hostKey))
  return toHex(new Uint8Array(digest))
}
