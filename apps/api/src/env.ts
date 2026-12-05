import type { GameRoom } from './rooms/game-room'
import type { QuizLibrary } from './quizzes/quiz-library'

/**
 * Bindings available to the API Worker. Declared globally (below) so that
 * `import { env } from 'cloudflare:workers'` is typed in this package too; the
 * Workers Vitest pool's integration tests use that import.
 */
export interface ApiEnv {
  readonly GAME_ROOM: DurableObjectNamespace<GameRoom>
  readonly QUIZ_LIBRARY: DurableObjectNamespace<QuizLibrary>
}

declare global {
  namespace Cloudflare {
    // Must stay in sync with `ApiEnv`; the fields are spelled out because an
    // empty interface merge is rejected by the lint config.
    interface Env {
      readonly GAME_ROOM: ApiEnv['GAME_ROOM']
      readonly QUIZ_LIBRARY: ApiEnv['QUIZ_LIBRARY']
    }
  }
}
