import { ErrorCodeSchema } from '@openquiz/shared'
import { Schema } from 'effect'

/**
 * The one typed error every API service fails with. `code` is part of the
 * shared contract, so routes map it to an HTTP status and a response body.
 */
export class ApiServiceError extends Schema.TaggedError<ApiServiceError>()('ApiServiceError', {
  code: ErrorCodeSchema,
  message: Schema.String,
}) {}

export function describeCause(cause: unknown): string {
  if (cause instanceof Error) {
    return cause.message
  }
  return String(cause)
}
