import { DurableObject } from 'cloudflare:workers'

/** Probe: placeholder quiz library. */
export class QuizLibrary extends DurableObject {
  listQuizzes(): Array<string> {
    return []
  }
}
