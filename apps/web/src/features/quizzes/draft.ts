import {
  CHOICE_TEXT_MAX_LENGTH,
  DEFAULT_TIME_LIMIT_SECONDS,
  MAX_CHOICES_PER_QUESTION,
  MAX_QUESTIONS_PER_QUIZ,
  MAX_TIME_LIMIT_SECONDS,
  MIN_CHOICES_PER_QUESTION,
  MIN_QUESTIONS_PER_QUIZ,
  MIN_TIME_LIMIT_SECONDS,
  QUESTION_TEXT_MAX_LENGTH,
  QUIZ_TITLE_MAX_LENGTH,
  QuizInputSchema,
} from '@openquiz/shared'
import type { Quiz, QuizInput, QuizQuestionInput } from '@openquiz/shared'
import { Result, Schema, SchemaIssue } from 'effect'

/** POST requires a playable quiz, not an empty draft. Name the sample in the library too. */
export const starterQuiz: QuizInput = {
  title: 'Untitled quiz (sample)',
  questions: [
    {
      text: 'Sample question: Which shape has three sides?',
      choices: ['Triangle', 'Square'],
      correctChoiceIndex: 0,
      timeLimitSeconds: DEFAULT_TIME_LIMIT_SECONDS,
    },
  ],
}

// Local keys survive inserting, moving and removing fields. They never go over the wire.
export type DraftQuestion = Omit<QuizQuestionInput, 'timeLimitSeconds' | 'choices'> & {
  key: string
  timeLimitSeconds: string
  choices: ReadonlyArray<{ key: string; text: string }>
}
export type Draft = { title: string; questions: ReadonlyArray<DraftQuestion> }

// These are React field keys, not persistent IDs or secrets. A per-page sequence
// works on a phone opening an HTTP dev server as well as on the deployed app.
let sequence = 0
function newFieldKey(): string {
  sequence += 1
  return `draft-${sequence}`
}

export function blankChoice() {
  return { key: newFieldKey(), text: '' }
}

export function blankQuestion(): DraftQuestion {
  return {
    key: newFieldKey(),
    text: '',
    choices: Array.from({ length: MIN_CHOICES_PER_QUESTION }, blankChoice),
    correctChoiceIndex: -1,
    timeLimitSeconds: String(DEFAULT_TIME_LIMIT_SECONDS),
  }
}

export function fromQuiz(quiz: Quiz): Draft {
  return {
    title: quiz.title,
    questions: quiz.questions.map((q) => ({
      key: `stored-${q.id}`,
      text: q.text,
      choices: q.choices.map((c) => ({ key: String(c.index), text: c.text })),
      correctChoiceIndex: q.correctChoiceIndex,
      timeLimitSeconds: String(q.timeLimitSeconds),
    })),
  }
}

export function removeChoice(q: DraftQuestion, index: number): DraftQuestion {
  if (q.choices.length <= MIN_CHOICES_PER_QUESTION || q.choices[index] === undefined) {
    return q
  }
  return {
    ...q,
    choices: q.choices.filter((_, i) => i !== index),
    // Don't silently change the answer key when deleting the correct choice.
    correctChoiceIndex:
      q.correctChoiceIndex === index
        ? -1
        : q.correctChoiceIndex - Number(q.correctChoiceIndex > index),
  }
}

export function moveQuestion(draft: Draft, from: number, by: -1 | 1): Draft {
  const question = draft.questions[from]
  if (question === undefined || draft.questions[from + by] === undefined) {
    return draft
  }
  const questions = [...draft.questions]
  questions.splice(from, 1)
  questions.splice(from + by, 0, question)
  return { ...draft, questions }
}

export type FieldErrors = ReadonlyMap<string, string>
export type Validation = { ok: true; input: QuizInput } | { ok: false; errors: FieldErrors }
const decode = Schema.decodeUnknownResult(QuizInputSchema, { errors: 'all' })
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()

function fieldMessage(path: string): string {
  if (path === 'title') {
    return `Enter a title (up to ${QUIZ_TITLE_MAX_LENGTH} characters).`
  }
  if (path.endsWith('.text')) {
    return `Enter a question (up to ${QUESTION_TEXT_MAX_LENGTH} characters).`
  }
  if (path.endsWith('.correctChoiceIndex')) {
    return 'Select the correct answer.'
  }
  if (path.endsWith('.timeLimitSeconds')) {
    return `Enter a whole number from ${MIN_TIME_LIMIT_SECONDS} to ${MAX_TIME_LIMIT_SECONDS}.`
  }
  if (path.endsWith('.choices')) {
    return `Use ${MIN_CHOICES_PER_QUESTION}–${MAX_CHOICES_PER_QUESTION} choices.`
  }
  if (path.includes('.choices.')) {
    return `Enter a choice (up to ${CHOICE_TEXT_MAX_LENGTH} characters).`
  }
  return `Use ${MIN_QUESTIONS_PER_QUIZ}–${MAX_QUESTIONS_PER_QUIZ} questions.`
}

export function validateDraft(draft: Draft): Validation {
  const result = decode({
    title: draft.title.trim(),
    questions: draft.questions.map((q) => ({
      text: q.text.trim(),
      choices: q.choices.map((choice) => choice.text.trim()),
      correctChoiceIndex: q.correctChoiceIndex,
      // Do not let a blank numeric input turn into the default time limit.
      timeLimitSeconds: Number(q.timeLimitSeconds),
    })),
  })
  if (Result.isSuccess(result)) {
    return { ok: true, input: result.success }
  }

  const errors = new Map<string, string>()
  for (const issue of formatIssues(result.failure.issue).issues) {
    const path =
      issue.path?.map((part) => String(typeof part === 'object' ? part.key : part)).join('.') ?? ''
    errors.set(path, fieldMessage(path))
  }
  return { ok: false, errors }
}
