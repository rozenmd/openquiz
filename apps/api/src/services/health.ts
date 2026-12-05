import type { HealthResponse } from '@openquiz/shared'
import { Context, Effect, Layer, Schema } from 'effect'

/** Must match the `service` literal in `HealthResponseSchema`. */
export const API_SERVICE_NAME = 'openquiz-api'
export const API_VERSION = '0.0.0'

/**
 * Typed error for the health service. Using a `Schema.TaggedError` gives the
 * route a `_tag` to match on (see `apps/api/src/app.ts`) and keeps errors
 * serialisable if they ever cross a Worker boundary.
 */
export class HealthCheckError extends Schema.TaggedError<HealthCheckError>()('HealthCheckError', {
  message: Schema.String,
}) {}

/**
 * Example service: this is the shape later API services should follow.
 * The service interface declares its own error type, and `layer` provides the
 * live implementation that the app runtime builds once per isolate.
 */
export class HealthService extends Context.Service<
  HealthService,
  {
    readonly check: Effect.Effect<HealthResponse, HealthCheckError>
  }
>()('openquiz/api/HealthService') {
  static readonly layer = Layer.sync(HealthService, () => {
    const startedAt = Date.now()

    const check = Effect.fn('HealthService.check')(function* () {
      const uptimeMs = Date.now() - startedAt
      if (uptimeMs < 0) {
        return yield* new HealthCheckError({
          message: 'System clock moved backwards while measuring uptime',
        })
      }

      return {
        status: 'ok',
        service: API_SERVICE_NAME,
        version: API_VERSION,
        uptimeSeconds: Math.floor(uptimeMs / 1000),
      } satisfies HealthResponse
    })()

    return HealthService.of({ check })
  })
}
