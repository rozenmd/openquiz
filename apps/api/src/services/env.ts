import { Context } from 'effect'
import type { ApiEnv } from '../env'

/**
 * Worker bindings as an Effect service. Routes provide it per request with
 * `Effect.provideService(EnvService, c.env)` (see `runRoute` in runtime.ts);
 * service methods `yield* EnvService` inside the method effect, not in the
 * layer, so the layer itself stays a per-isolate singleton.
 */
export class EnvService extends Context.Service<EnvService, ApiEnv>()('openquiz/api/EnvService') {}
