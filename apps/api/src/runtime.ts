import { Layer, ManagedRuntime } from 'effect'
import { HealthService } from './services/health'

/**
 * Every API service layer is merged here. Adding a service means adding its
 * layer to this list; routes then `yield*` the service and every type stays
 * checked.
 */
export const AppLayer = Layer.mergeAll(HealthService.layer)

// Shared across runtime instances so layers are memoised once per isolate.
const appMemoMap = Layer.makeMemoMapUnsafe()

export const appRuntime = ManagedRuntime.make(AppLayer, { memoMap: appMemoMap })

export type AppRuntime = typeof appRuntime
