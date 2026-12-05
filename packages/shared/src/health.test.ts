import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { HealthResponseSchema } from './health'

const validHealthResponse = {
  status: 'ok',
  service: 'openquiz-api',
  version: '0.0.0',
  uptimeSeconds: 12,
}

describe('HealthResponseSchema', () => {
  it('decodes a valid health response', () => {
    const result = Schema.decodeUnknownResult(HealthResponseSchema)(validHealthResponse)

    expect(Result.isSuccess(result)).toBe(true)
    if (Result.isSuccess(result)) {
      expect(result.success.status).toBe('ok')
      expect(result.success.uptimeSeconds).toBe(12)
    }
  })

  it('rejects a response with an unknown status', () => {
    const result = Schema.decodeUnknownResult(HealthResponseSchema)({
      ...validHealthResponse,
      status: 'degraded',
    })

    expect(Result.isFailure(result)).toBe(true)
  })

  it('rejects a response with a missing field', () => {
    const { uptimeSeconds: _uptimeSeconds, ...withoutUptime } = validHealthResponse
    const result = Schema.decodeUnknownResult(HealthResponseSchema)(withoutUptime)

    expect(Result.isFailure(result)).toBe(true)
  })
})
