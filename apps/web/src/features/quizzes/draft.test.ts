import type { Quiz } from '@openquiz/shared'
import {
  DEFAULT_TIME_LIMIT_SECONDS,
  MAX_QUESTIONS_PER_QUIZ,
  QUIZ_TITLE_MAX_LENGTH,
  toQuizQuestions,
} from '@openquiz/shared'
import { describe, expect, it } from 'vite-plus/test'
import {
  blankQuestion,
  fromQuiz,
  moveQuestion,
  removeChoice,
  starterQuiz,
  validateDraft,
} from './draft'

const quiz: Quiz = {
  id: 'quiz-1',
  ...starterQuiz,
  questions: toQuizQuestions(starterQuiz, () => 'q-1'),
  createdAt: 0,
  updatedAt: 0,
}

describe('quiz draft', () => {
  it('round-trips the playable starter and keeps UI keys off the wire', () => {
    expect(validateDraft(fromQuiz(quiz))).toEqual({ ok: true, input: starterQuiz })
    expect(blankQuestion().timeLimitSeconds).toBe(String(DEFAULT_TIME_LIMIT_SECONDS))
  })

  it('maps simultaneous schema issues to the corresponding fields, including unselected answers', () => {
    const result = validateDraft({
      title: ' '.repeat(3),
      questions: [{ ...blankQuestion(), timeLimitSeconds: '' }],
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect([...result.errors.keys()].toSorted()).toEqual(
        [
          'title',
          'questions.0.text',
          'questions.0.choices.0',
          'questions.0.choices.1',
          'questions.0.correctChoiceIndex',
          'questions.0.timeLimitSeconds',
        ].toSorted(),
      )
    }
  })

  it('uses the shared bounds for title, total questions, choices, and numeric limits', () => {
    const draft = fromQuiz(quiz)
    const q = blankQuestion()
    const result = validateDraft({
      title: 'x'.repeat(QUIZ_TITLE_MAX_LENGTH + 1),
      questions: [
        { ...q, text: 'Q', choices: [{ key: 'a', text: 'A' }], timeLimitSeconds: '20.5' },
      ],
    })
    if (result.ok) {
      throw new Error('invalid draft accepted')
    }
    expect([...result.errors.keys()]).toEqual(
      expect.arrayContaining(['title', 'questions.0.choices', 'questions.0.timeLimitSeconds']),
    )
    expect(validateDraft({ ...draft, questions: [] })).toMatchObject({ ok: false })
    expect(
      validateDraft({
        ...draft,
        questions: Array.from({ length: MAX_QUESTIONS_PER_QUIZ + 1 }, () => q),
      }),
    ).toMatchObject({ ok: false })
  })

  it('keeps the correct answer with its choice, or requires a new answer when it is removed', () => {
    const question = {
      ...blankQuestion(),
      choices: [
        { key: 'a', text: 'A' },
        { key: 'b', text: 'B' },
        { key: 'c', text: 'C' },
      ],
      correctChoiceIndex: 1,
    }
    expect(removeChoice(question, 0).correctChoiceIndex).toBe(0)
    expect(removeChoice(question, 2).correctChoiceIndex).toBe(1)
    expect(removeChoice(question, 1).correctChoiceIndex).toBe(-1)
    const two = removeChoice(question, 2)
    expect(removeChoice(two, 0)).toBe(two)
  })

  it('moves the whole question, never wraps, and does not mutate the saved order', () => {
    const a = blankQuestion()
    const b = blankQuestion()
    const original = { title: 'T', questions: [a, b] }
    const moved = moveQuestion(original, 1, -1)
    expect(moved.questions).toEqual([b, a])
    expect(original.questions).toEqual([a, b])
    expect(moveQuestion(moved, 0, 1)).toEqual(original)
    expect(moveQuestion(moved, 1, 1)).toBe(moved)
  })
})
