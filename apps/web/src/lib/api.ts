import type { HealthResponse } from '@openquiz/shared'
import { HealthResponseSchema } from '@openquiz/shared'
import { Result, Schema } from 'effect'

export type HealthResult =
  | { readonly ok: true; readonly health: HealthResponse }
  | { readonly ok: false; readonly message: string }

/** Injected in tests; in the app it is the dev server URL or the API service binding. */
export type ApiTransport = (path: string) => Promise<Response>

const DEV_API_ORIGIN = 'http://localhost:8787'
const API_ORIGIN = 'https://openquiz-api'

const decodeHealth = Schema.decodeUnknownResult(HealthResponseSchema)

async function apiTransport(path: string): Promise<Response> {
  if (import.meta.env.DEV) {
    return fetch(new URL(path, DEV_API_ORIGIN))
  }

  // In production the web Worker reaches the API Worker through the `API`
  // service binding declared in apps/web/wrangler.jsonc.
  const { env } = await import('cloudflare:workers')
  return env.API.fetch(new Request(new URL(path, API_ORIGIN)))
}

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
