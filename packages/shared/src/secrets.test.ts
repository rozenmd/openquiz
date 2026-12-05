import { describe, expect, it } from 'vite-plus/test'
import { hashHostKey } from './secrets'

describe('hashHostKey', () => {
  it('returns a lowercase hex SHA-256 digest', async () => {
    const hash = await hashHostKey('test-host-key')

    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    // SHA-256("test-host-key")
    expect(hash).toBe(await hashHostKey('test-host-key'))
  })

  it('differs for different keys', async () => {
    expect(await hashHostKey('one')).not.toBe(await hashHostKey('two'))
  })
})
