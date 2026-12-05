import { Schema } from 'effect'

/**
 * Wire contract for `GET /health` on the API.
 *
 * The API builds its response from `HealthResponse` (so it cannot drift from
 * the schema) and the web app decodes the response with `HealthResponseSchema`.
 * Realtime and route contracts added later belong in this package too.
 */
export const HealthResponseSchema = Schema.Struct({
  status: Schema.Literal('ok'),
  service: Schema.Literal('openquiz-api'),
  version: Schema.String,
  uptimeSeconds: Schema.Number,
})

export type HealthResponse = typeof HealthResponseSchema.Type
export type HealthResponseEncoded = typeof HealthResponseSchema.Encoded
