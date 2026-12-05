import { describe, expect, it } from 'vite-plus/test'
import { getHealth } from './api'

const validBody = {
  status: 'ok',
  service: 'openquiz-api',
  version: '0.0.0',
  uptimeSeconds: 3,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('getHealth', () => {
  it('decodes a valid health response', async () => {
    const result = await getHealth(async () => jsonResponse(validBody))

    expect(result).toEqual({
      ok: true,
      health: validBody,
    })
  })

  it('reports a non-2xx response', async () => {
    const result = await getHealth(async () => jsonResponse({ error: 'boom' }, 503))

    expect(result).toEqual({ ok: false, message: 'API responded with HTTP 503' })
  })

  it('reports a body that does not match the schema', async () => {
    const result = await getHealth(async () => jsonResponse({ status: 'ok' }))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toContain('HealthResponseSchema')
    }
  })

  it('reports a transport failure', async () => {
    const result = await getHealth(async () => {
      throw new Error('connection refused')
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toContain('connection refused')
    }
  })
})
