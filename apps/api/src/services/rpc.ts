import type { ErrorCode } from '@openquiz/shared'
import { Effect } from 'effect'
import { ApiServiceError, describeCause } from '../services/api-error'

/**
 * Durable Object RPC cannot carry typed errors: a thrown error arrives as an
 * opaque message from another isolates worth of code. Every DO method therefore
 * returns an `RpcResult` and the calling Effect service unwraps it, so error
 * codes survive the boundary. Copy this when adding DO methods.
 */
export type RpcResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: ErrorCode; readonly message: string }

export function rpcOk<T>(value: T): RpcResult<T> {
  return { ok: true, value }
}

export function rpcError<T = never>(code: ErrorCode, message: string): RpcResult<T> {
  return { ok: false, code, message }
}

/** Runs an RPC call, mapping transport failures to `internal`. */
export function callPromise<T>(call: () => Promise<T>): Effect.Effect<T, ApiServiceError> {
  return Effect.tryPromise({
    try: call,
    catch: (cause) =>
      new ApiServiceError({ code: 'internal', message: describeCause(cause) }),
  })
}

/** Runs an RPC call that returns a typed `RpcResult` and unwraps it. */
export function callRpc<T>(call: () => Promise<RpcResult<T>>): Effect.Effect<T, ApiServiceError> {
  return callPromise(call).pipe(Effect.flatMap(unwrapRpc))
}

export function unwrapRpc<T>(result: RpcResult<T>): Effect.Effect<T, ApiServiceError> {
  return result.ok
    ? Effect.succeed(result.value)
    : Effect.fail(new ApiServiceError({ code: result.code, message: result.message }))
}
