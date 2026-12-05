import { createApp } from './app'
import { appRuntime } from './runtime'

export { GameRoom } from './rooms/game-room'
export { QuizLibrary } from './quizzes/quiz-library'

const app = createApp(appRuntime)

export default app
