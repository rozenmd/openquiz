import { describe, expect, it } from 'vite-plus/test'
import { HOST_KEY_COOKIE, isValidHostKey, readHostKeyCookie } from './host-key'

const hostKey = 'a'.repeat(64)

describe('host key cookie helpers', () => {
  it('validates lowercase hex host keys', () => {
    expect(isValidHostKey(hostKey)).toBe(true)
    expect(isValidHostKey('not-a-key')).toBe(false)
    expect(isValidHostKey('A'.repeat(64))).toBe(false)
    expect(isValidHostKey(undefined)).toBe(false)
  })

  it('reads the host key out of a cookie header', () => {
    expect(readHostKeyCookie(`${HOST_KEY_COOKIE}=${hostKey}`)).toBe(hostKey)
    expect(readHostKeyCookie(`other=1; ${HOST_KEY_COOKIE}=${hostKey}; another=2`)).toBe(hostKey)
  })

  it('ignores missing, malformed and unrelated cookies', () => {
    expect(readHostKeyCookie(null)).toBeUndefined()
    expect(readHostKeyCookie('other=1')).toBeUndefined()
    expect(readHostKeyCookie(`${HOST_KEY_COOKIE}=broken`)).toBeUndefined()
  })
})
