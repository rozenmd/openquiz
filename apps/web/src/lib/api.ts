import type { ApiError, ErrorCode, HealthResponse } from '@openquiz/shared'
import { ApiErrorSchema, HealthResponseSchema } from '@openquiz/shared'
import { Result, Schema } from 'effect'

/**
 * Typed results from the API. Routes render failures as data; nothing throws
 * across the server-function boundary.
 */
export type ApiResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false
      readonly code: ErrorCode
      readonly message: string
      readonly status: number
    }

export type HealthResult =
  | { readonly ok: true; readonly health: HealthResponse }
  | { readonly ok: false; readonly message: string }

/** Injected in tests; in the app it is the dev API origin or the `API` binding. */
export type ApiTransport = (path: string, init?: RequestInit) => Promise<Response>

const DEV_API_ORIGIN = 'http://localhost:8787'
const API_ORIGIN = 'https://openquiz-api'

/**
 * Server-side transport to the API Worker. In development the web Worker (or
 * the Vite dev server) calls the API dev server; in production it uses the
 * `API` service binding declared in apps/web/wrangler.jsonc.
 */
export async function apiTransport(path: string, init?: RequestInit): Promise<Response> {
  if (import.meta.env.DEV) {
    return fetch(new URL(path, DEV_API_ORIGIN), init)
  }

  const { env } = await import('cloudflare:workers')
  return env.API.fetch(new Request(new URL(path, API_ORIGIN), init))
}

type DecoderSchema = Parameters<typeof Schema.decodeUnknownResult>[0] & {
  readonly Type: unknown
}

/** Parses a JSON body; `null` when the body is empty or not JSON. */
async function readJson(response: Response): Promise<Schema.Json> {
  try {
    const body: unknown = await response.json()
    const decoded = Schema.decodeUnknownResult(Schema.Json)(body)
    return Result.isSuccess(decoded) ? decoded.success : null
  } catch {
    return null
  }
}

function failure<T>(status: number, code: ErrorCode, message: string): ApiResult<T> {
  return { ok: false, status, code, message }
}

export interface ApiRequestOptions {
  readonly method?: string
  readonly body?: unknown
  /** Forwarded as `Authorization: Bearer`; never sent to the browser. */
  readonly hostKey?: string
}

/**
 * Calls an API route and decodes its JSON response with a shared schema.
 * Error responses are decoded as `ApiErrorSchema`, so routes get a typed code.
 */
export async function requestJson<S extends DecoderSchema>(
  schema: S,
  path: string,
  options: ApiRequestOptions = {},
  transport: ApiTransport = apiTransport,
): Promise<ApiResult<S['Type']>> {
  let response: Response

  try {
    const headers = new Headers()
    if (options.hostKey !== undefined) {
      headers.set('Authorization', `Bearer ${options.hostKey}`)
    }
    const init: RequestInit = { method: options.method ?? 'GET', headers }
    if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json')
      init.body = JSON.stringify(options.body)
    }
    response = await transport(path, init)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return failure(0, 'internal', `Could not reach the API (${detail})`)
  }

  const payload = await readJson(response)
  if (!response.ok) {
    const decoded = Schema.decodeUnknownResult(ApiErrorSchema)(payload)
    return Result.isSuccess(decoded)
      ? failure(response.status, decoded.success.error, decoded.success.message)
      : failure(response.status, 'internal', `API responded with HTTP ${response.status}`)
  }

  const decoded = Schema.decodeUnknownResult(schema)(payload)
  if (Result.isFailure(decoded)) {
    return failure(
      response.status,
      'internal',
      'API returned a body that does not match the schema',
    )
  }

  return { ok: true, value: decoded.success }
}

/** Calls an API route that returns no body (for example `DELETE /quizzes/:id`). */
export async function requestVoid(
  path: string,
  options: ApiRequestOptions = {},
  transport: ApiTransport = apiTransport,
): Promise<ApiResult<null>> {
  let response: Response
  try {
    const headers = new Headers()
    if (options.hostKey !== undefined) {
      headers.set('Authorization', `Bearer ${options.hostKey}`)
    }
    response = await transport(path, { method: options.method ?? 'POST', headers })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return failure(0, 'internal', `Could not reach the API (${detail})`)
  }

  if (!response.ok) {
    const decoded = Schema.decodeUnknownResult(ApiErrorSchema)(await readJson(response))
    return Result.isSuccess(decoded)
      ? failure(response.status, decoded.success.error, decoded.success.message)
      : failure(response.status, 'internal', `API responded with HTTP ${response.status}`)
  }

  return { ok: true, value: null }
}

/** Decodes an error body; exported for tests. */
export function decodeApiError(body: unknown): ApiError | null {
  const decoded = Schema.decodeUnknownResult(ApiErrorSchema)(body)
  return Result.isSuccess(decoded) ? decoded.success : null
}

const decodeHealth = Schema.decodeUnknownResult(HealthResponseSchema)

/**
 * Calls `GET /health` and decodes the response with the shared schema.
 * Failures are returned as data so the route can render them.
 */
export async function getHealth(transport: ApiTransport = apiTransport): Promise<HealthResult> {
  let response: Response

  try {
    response = await transport('/health')
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { ok: false, message: `Could not reach the API (${detail})` }
  }

  if (!response.ok) {
    return { ok: false, message: `API responded with HTTP ${response.status}` }
  }

  const body: unknown = await response.json().catch(() => undefined)
  const decoded = decodeHealth(body)

  if (Result.isFailure(decoded)) {
    return {
      ok: false,
      message: 'API returned a body that does not match HealthResponseSchema',
    }
  }

  return { ok: true, health: decoded.success }
}
