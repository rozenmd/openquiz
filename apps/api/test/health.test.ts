import { HealthResponseSchema } from '@openquiz/shared'
import { Effect, Layer, ManagedRuntime, Result, Schema } from 'effect'
import { afterAll, describe, expect, it } from 'vite-plus/test'
import { createApp } from '../src/app'
import { GameRoomsService } from '../src/rooms/room-service'
import { QuizLibraryService } from '../src/quizzes/quiz-service'
import { appRuntime } from '../src/runtime'
import { HealthCheckError, HealthService } from '../src/services/health'

const app = createApp(appRuntime)

afterAll(async () => {
  await appRuntime.dispose()
})

describe('GET /health', () => {
  it('returns a response that matches the shared schema', async () => {
    const response = await app.request('/health')

    expect(response.status).toBe(200)

    const body = await response.json()
    const decoded = Schema.decodeUnknownResult(HealthResponseSchema)(body)

    if (Result.isFailure(decoded)) {
      throw new Error(`Health response did not match the schema: ${String(decoded.failure)}`)
    }

    expect(decoded.success.status).toBe('ok')
    expect(decoded.success.service).toBe('openquiz-api')
    expect(decoded.success.uptimeSeconds).toBeGreaterThanOrEqual(0)
  })

  it('maps a typed service error to a 500 response', async () => {
    // The app runtime carries every service, so the fake runtime provides the
    // real quiz and room layers next to a failing health service.
    const failingRuntime = ManagedRuntime.make(
      Layer.mergeAll(
        Layer.succeed(
          HealthService,
          HealthService.of({
            check: Effect.fail(new HealthCheckError({ message: 'health check failed' })),
          }),
        ),
        QuizLibraryService.layer,
        GameRoomsService.layer,
      ),
    )
    const failingApp = createApp(failingRuntime)

    try {
      const response = await failingApp.request('/health')

      expect(response.status).toBe(500)
      expect(await response.json()).toEqual({
        error: 'HealthCheckError',
        message: 'health check failed',
      })
    } finally {
      await failingRuntime.dispose()
    }
  })
})
