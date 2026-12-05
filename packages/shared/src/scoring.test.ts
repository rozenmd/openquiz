import { describe, expect, it } from 'vite-plus/test'
import { MAX_POINTS_PER_ANSWER, MIN_CORRECT_POINTS_PER_ANSWER, scoreAnswer } from './scoring'

describe('scoreAnswer', () => {
  it('awards the maximum for an instant correct answer', () => {
    expect(scoreAnswer({ correct: true, elapsedMs: 0, timeLimitSeconds: 20 })).toBe(
      MAX_POINTS_PER_ANSWER,
    )
  })

  it('awards the floor for a correct answer exactly at the deadline', () => {
    expect(scoreAnswer({ correct: true, elapsedMs: 20_000, timeLimitSeconds: 20 })).toBe(
      MIN_CORRECT_POINTS_PER_ANSWER,
    )
  })

  it('clamps answers that arrive after the deadline to the floor', () => {
    expect(scoreAnswer({ correct: true, elapsedMs: 25_000, timeLimitSeconds: 20 })).toBe(
      MIN_CORRECT_POINTS_PER_ANSWER,
    )
  })

  it('clamps negative elapsed times to an instant answer', () => {
    expect(scoreAnswer({ correct: true, elapsedMs: -5, timeLimitSeconds: 20 })).toBe(
      MAX_POINTS_PER_ANSWER,
    )
  })

  it('awards three quarters of the maximum at half the limit', () => {
    expect(scoreAnswer({ correct: true, elapsedMs: 10_000, timeLimitSeconds: 20 })).toBe(750)
  })

  it('rounds to the nearest point', () => {
    // 1000 * (1 - (3333 / 20000) / 2) = 916.675
    expect(scoreAnswer({ correct: true, elapsedMs: 3333, timeLimitSeconds: 20 })).toBe(917)
  })

  it('never awards points for a wrong answer', () => {
    expect(scoreAnswer({ correct: false, elapsedMs: 0, timeLimitSeconds: 20 })).toBe(0)
    expect(scoreAnswer({ correct: false, elapsedMs: 20_000, timeLimitSeconds: 5 })).toBe(0)
  })

  it('scales with the question time limit', () => {
    expect(scoreAnswer({ correct: true, elapsedMs: 5000, timeLimitSeconds: 10 })).toBe(750)
    expect(scoreAnswer({ correct: true, elapsedMs: 5000, timeLimitSeconds: 120 })).toBe(979)
  })

  it('stays within the documented range for correct answers', () => {
    for (const elapsedMs of [0, 1, 250, 999, 5000, 19_999, 20_000]) {
      const points = scoreAnswer({ correct: true, elapsedMs, timeLimitSeconds: 20 })
      expect(points).toBeGreaterThanOrEqual(MIN_CORRECT_POINTS_PER_ANSWER)
      expect(points).toBeLessThanOrEqual(MAX_POINTS_PER_ANSWER)
    }
  })
})
