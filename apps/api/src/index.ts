import { createApp } from './app'
import { appRuntime } from './runtime'

const app = createApp(appRuntime)

// Durable Object classes (for example a game room) will be exported from this
// module once they exist, e.g. `export { GameRoom } from './durable-objects/game-room'`.
// Their bindings and SQLite migrations go in wrangler.jsonc.
export default app
