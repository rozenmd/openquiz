/**
 * Answer scoring. The room is authoritative: it measures the elapsed time from
 * when the question started to when the answer arrived and awards:
 *
 *   correct:   round(1000 * (1 - (elapsed / limit) / 2))
 *   incorrect: 0
 *
 * A correct answer is therefore worth between 500 (answered exactly at the
 * deadline) and 1000 points (answered immediately). Answers that arrive after
 * the deadline are clamped to the 500-point floor.
 */

export const MAX_POINTS_PER_ANSWER = 1000
export const MIN_CORRECT_POINTS_PER_ANSWER = MAX_POINTS_PER_ANSWER / 2

export interface ScoreAnswerInput {
  readonly correct: boolean
  readonly elapsedMs: number
  readonly timeLimitSeconds: number
}

/**
 * Pure scoring function shared by the room engine and the UI tests.
 * `timeLimitSeconds` must be a positive number (the contracts enforce 5-120).
 */
export function scoreAnswer({ correct, elapsedMs, timeLimitSeconds }: ScoreAnswerInput): number {
  if (!correct) {
    return 0
  }

  const limitMs = Math.max(1, timeLimitSeconds * 1000)
  const elapsed = Math.min(Math.max(elapsedMs, 0), limitMs)
  const points = MAX_POINTS_PER_ANSWER * (1 - elapsed / limitMs / 2)

  return Math.round(points)
}
