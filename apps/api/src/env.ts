import type { GameRoom } from './rooms/game-room'
import type { QuizLibrary } from './quizzes/quiz-library'

/**
 * Bindings available to the API Worker. Declared globally so that
 * `import { env } from 'cloudflare:workers'` is typed in this package too (the
 * Workers Vitest pool's integration tests use that).
 */
export interface ApiEnv {
  readonly GAME_ROOM: DurableObjectNamespace<GameRoom>
  readonly QUIZ_LIBRARY: DurableObjectNamespace<QuizLibrary>
}

declare global {
  namespace Cloudflare {
    interface Env extends ApiEnv {}
  }
}
