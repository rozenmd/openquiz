import { Result, Schema } from 'effect'
import { describe, expect, it } from 'vite-plus/test'
import {
  QuizInputSchema,
  QuizSchema,
  QuizSummarySchema,
  summarizeQuiz,
  toQuizQuestions,
} from './quiz'

const validQuestion = {
  id: 'question-1',
  text: 'Which planet is closest to the sun?',
  choices: [
    { index: 0, text: 'Mercury' },
    { index: 1, text: 'Venus' },
    { index: 2, text: 'Earth' },
  ],
  correctChoiceIndex: 0,
  timeLimitSeconds: 20,
}

const validQuiz = {
  id: 'quiz-1',
  title: 'Solar system',
  questions: [validQuestion],
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
}

const validInput = {
  title: 'Solar system',
  questions: [
    {
      text: 'Which planet is closest to the sun?',
      choices: ['Mercury', 'Venus', 'Earth'],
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

describe('QuizSchema', () => {
  it('round-trips a valid quiz through decode and encode', () => {
    const decoded = expectSuccess(Schema.decodeUnknownResult(QuizSchema)(validQuiz))
    expect(Schema.encodeSync(QuizSchema)(decoded)).toEqual(validQuiz)
  })

  it('rejects a question whose answer points past its choices', () => {
    const result = Schema.decodeUnknownResult(QuizSchema)({
      ...validQuiz,
      questions: [{ ...validQuestion, correctChoiceIndex: 3 }],
    })

    expect(Result.isFailure(result)).toBe(true)
  })

  it('rejects non-contiguous choice indexes', () => {
    const result = Schema.decodeUnknownResult(QuizSchema)({
      ...validQuiz,
      questions: [
        {
          ...validQuestion,
          choices: [
            { index: 0, text: 'Mercury' },
            { index: 2, text: 'Venus' },
          ],
        },
      ],
    })

    expect(Result.isFailure(result)).toBe(true)
  })

  it('rejects a quiz with no questions', () => {
    expect(
      Result.isFailure(Schema.decodeUnknownResult(QuizSchema)({ ...validQuiz, questions: [] })),
    ).toBe(true)
  })

  it('rejects a time limit outside 5-120 seconds', () => {
    for (const timeLimitSeconds of [4, 121]) {
      const result = Schema.decodeUnknownResult(QuizSchema)({
        ...validQuiz,
        questions: [{ ...validQuestion, timeLimitSeconds }],
      })
      expect(Result.isFailure(result)).toBe(true)
    }
  })

  it('rejects titles with surrounding whitespace', () => {
    expect(
      Result.isFailure(Schema.decodeUnknownResult(QuizSchema)({ ...validQuiz, title: ' Demo ' })),
    ).toBe(true)
  })
})

describe('QuizInputSchema', () => {
  it('applies the default time limit when it is omitted', () => {
    const input = expectSuccess(Schema.decodeUnknownResult(QuizInputSchema)(validInput))
    expect(input.questions[0]?.timeLimitSeconds).toBe(20)
  })

  it('accepts an explicit time limit', () => {
    const input = expectSuccess(
      Schema.decodeUnknownResult(QuizInputSchema)({
        ...validInput,
        questions: [{ ...validInput.questions[0], timeLimitSeconds: 45 }],
      }),
    )
    expect(input.questions[0]?.timeLimitSeconds).toBe(45)
  })

  it('rejects a question with more than four choices', () => {
    const result = Schema.decodeUnknownResult(QuizInputSchema)({
      ...validInput,
      questions: [
        { ...validInput.questions[0], choices: ['a', 'b', 'c', 'd', 'e'], correctChoiceIndex: 0 },
      ],
    })

    expect(Result.isFailure(result)).toBe(true)
  })

  it('rejects a question with a single choice', () => {
    const result = Schema.decodeUnknownResult(QuizInputSchema)({
      ...validInput,
      questions: [{ ...validInput.questions[0], choices: ['a'] }],
    })

    expect(Result.isFailure(result)).toBe(true)
  })

  it('rejects a correct answer that does not exist', () => {
    const result = Schema.decodeUnknownResult(QuizInputSchema)({
      ...validInput,
      questions: [{ ...validInput.questions[0], choices: ['a', 'b'], correctChoiceIndex: 2 }],
    })

    expect(Result.isFailure(result)).toBe(true)
  })

  it('rejects more than 50 questions', () => {
    const questions = Array.from({ length: 51 }, () => validInput.questions[0])
    expect(
      Result.isFailure(Schema.decodeUnknownResult(QuizInputSchema)({ ...validInput, questions })),
    ).toBe(true)
  })
})

describe('well-formed Unicode text', () => {
  const loneHighSurrogate = '\ud800'
  const loneLowSurrogate = '\udfff'

  it('rejects unpaired surrogates in stored titles, question texts and choice texts', () => {
    for (const title of [`Solar ${loneHighSurrogate}`, `Solar ${loneLowSurrogate}`]) {
      const result = Schema.decodeUnknownResult(QuizSchema)({ ...validQuiz, title })
      expect(Result.isFailure(result)).toBe(true)
    }

    expect(
      Result.isFailure(
        Schema.decodeUnknownResult(QuizSchema)({
          ...validQuiz,
          questions: [{ ...validQuestion, text: `Which planet ${loneHighSurrogate}` }],
        }),
      ),
    ).toBe(true)

    expect(
      Result.isFailure(
        Schema.decodeUnknownResult(QuizSchema)({
          ...validQuiz,
          questions: [
            {
              ...validQuestion,
              choices: [
                { index: 0, text: `Mercury ${loneLowSurrogate}` },
                { index: 1, text: 'Venus' },
              ],
            },
          ],
        }),
      ),
    ).toBe(true)
  })

  it('rejects unpaired surrogates in editor input', () => {
    const bodies = [
      { ...validInput, title: `Solar ${loneHighSurrogate}` },
      {
        ...validInput,
        questions: [{ ...validInput.questions[0], text: `Question ${loneLowSurrogate}` }],
      },
      {
        ...validInput,
        questions: [
          { ...validInput.questions[0], choices: [`Mercury ${loneHighSurrogate}`, 'Venus'] },
        ],
      },
    ]

    for (const body of bodies) {
      expect(Result.isFailure(Schema.decodeUnknownResult(QuizInputSchema)(body))).toBe(true)
    }
  })

  it('accepts valid surrogate pairs', () => {
    const title = 'Solar system 🚀'
    expect(Result.isSuccess(Schema.decodeUnknownResult(QuizSchema)({ ...validQuiz, title }))).toBe(
      true,
    )

    const input = {
      ...validInput,
      title,
      questions: [{ ...validInput.questions[0], choices: ['🚀', '🛰️'] }],
    }
    expect(Result.isSuccess(Schema.decodeUnknownResult(QuizInputSchema)(input))).toBe(true)
  })
})

describe('quiz helpers', () => {
  it('summarizes a quiz', () => {
    const quiz = expectSuccess(Schema.decodeUnknownResult(QuizSchema)(validQuiz))
    const summary = summarizeQuiz(quiz)

    expect(Schema.encodeSync(QuizSummarySchema)(summary)).toEqual({
      id: 'quiz-1',
      title: 'Solar system',
      questionCount: 1,
      updatedAt: validQuiz.updatedAt,
    })
  })

  it('turns editor input into stored questions with generated ids', () => {
    const input = expectSuccess(Schema.decodeUnknownResult(QuizInputSchema)(validInput))
    let next = 0
    const questions = toQuizQuestions(input, () => `generated-${next++}`)

    expect(questions).toEqual([
      {
        id: 'generated-0',
        text: 'Which planet is closest to the sun?',
        choices: [
          { index: 0, text: 'Mercury' },
          { index: 1, text: 'Venus' },
          { index: 2, text: 'Earth' },
        ],
        correctChoiceIndex: 0,
        timeLimitSeconds: 20,
      },
    ])
  })
})
