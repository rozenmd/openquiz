import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import { UpdateQuizRequestSchema } from './api'
import { QuizInputSchema } from './quiz'

const validInput = {
  title: 'Solar system',
  questions: [
    {
      text: 'Which planet is closest to the sun?',
      choices: ['Mercury', 'Venus'],
      correctChoiceIndex: 0,
    },
  ],
}

function expectSuccess<T>(result: Result.Result<T, unknown>): T {
  if (Result.isFailure(result)) {
    throw new Error(`expected a successful decode: ${String(result.failure)}`)
  }
  return result.success
}

function expectFailure(body: unknown): void {
  expect(Result.isFailure(Schema.decodeUnknownResult(UpdateQuizRequestSchema)(body))).toBe(true)
}

describe('UpdateQuizRequestSchema', () => {
  it('accepts the quiz fields without a precondition', () => {
    const decoded = expectSuccess(Schema.decodeUnknownResult(UpdateQuizRequestSchema)(validInput))

    expect(decoded.title).toBe('Solar system')
    expect(decoded.questions).toHaveLength(1)
    expect(decoded.questions[0]?.timeLimitSeconds).toBe(20)
    expect(decoded.expectedUpdatedAt).toBeUndefined()
  })

  it('accepts a matching epoch-millisecond precondition field', () => {
    const expectedUpdatedAt = 1_700_000_000_000
    const decoded = expectSuccess(
      Schema.decodeUnknownResult(UpdateQuizRequestSchema)({ ...validInput, expectedUpdatedAt }),
    )

    expect(decoded.expectedUpdatedAt).toBe(expectedUpdatedAt)
  })

  it('rejects a malformed precondition', () => {
    for (const expectedUpdatedAt of [-1, 1.5, 2 ** 53, 'yesterday', null, true]) {
      expectFailure({ ...validInput, expectedUpdatedAt })
    }
  })

  it('still validates the quiz body', () => {
    expectFailure({ ...validInput, title: '' })
    expectFailure({ ...validInput, questions: [] })
    expectFailure({ ...validInput, questions: undefined })
  })

  it('keeps QuizInputSchema working for POST callers', () => {
    expect(Result.isSuccess(Schema.decodeUnknownResult(QuizInputSchema)(validInput))).toBe(true)
  })
})
