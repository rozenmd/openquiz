import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'

type CookieOptions = {
  httpOnly?: boolean
  sameSite?: string
  path?: string
  secure?: boolean
  maxAge?: number
}

const state = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  set: [] as Array<{ name: string; value: string; options: CookieOptions }>,
}))

vi.mock('@tanstack/react-start/server', () => ({
  getCookie: () => state.cookie,
  setCookie: (name: string, value: string, options: CookieOptions) => {
    state.set.push({ name, value, options })
  },
}))

const { hostKeyForRequest } = await import('./host-key')
const { HOST_KEY_COOKIE, isValidHostKey } = await import('../lib/host-key')

const existingKey = 'b'.repeat(64)

beforeEach(() => {
  state.cookie = undefined
  state.set.length = 0
})

describe('hostKeyForRequest', () => {
  it('issues and sets a key on first use', () => {
    const key = hostKeyForRequest()
    expect(isValidHostKey(key)).toBe(true)
    expect(state.set).toHaveLength(1)
    expect(state.set[0]).toMatchObject({
      name: HOST_KEY_COOKIE,
      value: key,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      },
    })
  })

  it('renews an existing key without changing its value', () => {
    state.cookie = existingKey
    const key = hostKeyForRequest()
    expect(key).toBe(existingKey)
    expect(state.set).toHaveLength(1)
    expect(state.set[0]).toMatchObject({
      name: HOST_KEY_COOKIE,
      value: existingKey,
      options: { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 365 },
    })
  })

  it('replaces a malformed key instead of trusting it', () => {
    state.cookie = 'not-a-key'
    const key = hostKeyForRequest()
    expect(key).not.toBe('not-a-key')
    expect(isValidHostKey(key)).toBe(true)
    expect(state.set[0]?.value).toBe(key)
  })
})
