import { Effect, Schema } from 'effect'
import { QuestionIdSchema, QuizIdSchema, TimestampSchema } from './common'
import {
  CHOICE_TEXT_MAX_LENGTH,
  CHOICE_TEXT_MIN_LENGTH,
  DEFAULT_TIME_LIMIT_SECONDS,
  MAX_CHOICES_PER_QUESTION,
  MAX_QUESTIONS_PER_QUIZ,
  MAX_TIME_LIMIT_SECONDS,
  MIN_CHOICES_PER_QUESTION,
  MIN_QUESTIONS_PER_QUIZ,
  MIN_TIME_LIMIT_SECONDS,
  QUESTION_TEXT_MAX_LENGTH,
  QUESTION_TEXT_MIN_LENGTH,
  QUIZ_TITLE_MAX_LENGTH,
  QUIZ_TITLE_MIN_LENGTH,
} from './limits'

const isTrimmed = Schema.makeFilter<string>((value) =>
  value === value.trim() ? undefined : 'must not start or end with whitespace',
)

/**
 * SQLite stores text as UTF-8, so an unpaired UTF-16 surrogate (possible when a
 * client slices a string in the middle of a surrogate pair) cannot round-trip:
 * it comes back as replacement characters. Reject it at every text boundary.
 */
function isWellFormedUnicode(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code >= 0xd8_00 && code <= 0xdb_ff) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xdc_00 && next <= 0xdf_ff) {
        index += 1
        continue
      }
      return false
    }
    if (code >= 0xdc_00 && code <= 0xdf_ff) {
      return false
    }
  }
  return true
}

const isWellFormedText = Schema.makeFilter<string>((value) =>
  isWellFormedUnicode(value) ? undefined : 'must not contain unpaired UTF-16 surrogates',
)

export const QuizTitleSchema = Schema.String.pipe(
  Schema.check(
    Schema.isBetweenLength(QUIZ_TITLE_MIN_LENGTH, QUIZ_TITLE_MAX_LENGTH),
    isTrimmed,
    isWellFormedText,
  ),
)
export type QuizTitle = typeof QuizTitleSchema.Type

export const QuestionTextSchema = Schema.String.pipe(
  Schema.check(
    Schema.isBetweenLength(QUESTION_TEXT_MIN_LENGTH, QUESTION_TEXT_MAX_LENGTH),
    isTrimmed,
    isWellFormedText,
  ),
)
export type QuestionText = typeof QuestionTextSchema.Type

export const ChoiceTextSchema = Schema.String.pipe(
  Schema.check(
    Schema.isBetweenLength(CHOICE_TEXT_MIN_LENGTH, CHOICE_TEXT_MAX_LENGTH),
    isTrimmed,
    isWellFormedText,
  ),
)
export type ChoiceText = typeof ChoiceTextSchema.Type

export const TimeLimitSecondsSchema = Schema.Int.pipe(
  Schema.check(
    Schema.isBetween({
      minimum: MIN_TIME_LIMIT_SECONDS,
      maximum: MAX_TIME_LIMIT_SECONDS,
    }),
  ),
)
export type TimeLimitSeconds = typeof TimeLimitSecondsSchema.Type

/**
 * Index of a choice inside a question, 0-based. Answers point at the same
 * index; a question never reorders its choices after it is created.
 */
export const ChoiceIndexSchema = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 0, maximum: MAX_CHOICES_PER_QUESTION - 1 })),
)
export type ChoiceIndex = typeof ChoiceIndexSchema.Type

/** A choice as shown to players: text plus its stable position. */
export const ChoiceSchema = Schema.Struct({
  index: ChoiceIndexSchema,
  text: ChoiceTextSchema,
})
export type Choice = typeof ChoiceSchema.Type

const choicesAreContiguous = Schema.makeFilter<ReadonlyArray<Choice>>((choices) =>
  choices.every((choice, index) => choice.index === index)
    ? undefined
    : 'choice indexes must be 0-based and contiguous',
)

/** A stored question, including the answer key. */
export const QuizQuestionSchema = Schema.Struct({
  id: QuestionIdSchema,
  text: QuestionTextSchema,
  choices: Schema.Array(ChoiceSchema).pipe(
    Schema.check(Schema.isBetweenLength(MIN_CHOICES_PER_QUESTION, MAX_CHOICES_PER_QUESTION)),
    Schema.check(choicesAreContiguous),
  ),
  correctChoiceIndex: ChoiceIndexSchema,
  timeLimitSeconds: TimeLimitSecondsSchema,
}).pipe(
  Schema.check(
    Schema.makeFilter((question) =>
      question.correctChoiceIndex < question.choices.length
        ? undefined
        : {
            path: ['correctChoiceIndex'],
            issue: 'must point at one of the question choices',
          },
    ),
  ),
)
export type QuizQuestion = typeof QuizQuestionSchema.Type

/**
 * A question as submitted by the editor. The server assigns question ids and
 * applies the default time limit, so this shape has no id.
 */
export const QuizQuestionInputSchema = Schema.Struct({
  text: QuestionTextSchema,
  choices: Schema.Array(ChoiceTextSchema).pipe(
    Schema.check(Schema.isBetweenLength(MIN_CHOICES_PER_QUESTION, MAX_CHOICES_PER_QUESTION)),
  ),
  correctChoiceIndex: ChoiceIndexSchema,
  timeLimitSeconds: TimeLimitSecondsSchema.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(DEFAULT_TIME_LIMIT_SECONDS)),
  ),
}).pipe(
  Schema.check(
    Schema.makeFilter((question) =>
      question.correctChoiceIndex < question.choices.length
        ? undefined
        : {
            path: ['correctChoiceIndex'],
            issue: 'must point at one of the question choices',
          },
    ),
  ),
)
export type QuizQuestionInput = typeof QuizQuestionInputSchema.Type

/** Body of `POST /quizzes` and `PUT /quizzes/:quizId`. */
export const QuizInputSchema = Schema.Struct({
  title: QuizTitleSchema,
  questions: Schema.Array(QuizQuestionInputSchema).pipe(
    Schema.check(Schema.isBetweenLength(MIN_QUESTIONS_PER_QUIZ, MAX_QUESTIONS_PER_QUIZ)),
  ),
})
export type QuizInput = typeof QuizInputSchema.Type

const hasValidQuestionCount = Schema.makeFilter<ReadonlyArray<QuizQuestion>>((questions) =>
  questions.length >= MIN_QUESTIONS_PER_QUIZ && questions.length <= MAX_QUESTIONS_PER_QUIZ
    ? undefined
    : `a quiz must have between ${MIN_QUESTIONS_PER_QUIZ} and ${MAX_QUESTIONS_PER_QUIZ} questions`,
)

/** A stored quiz as returned by the quiz API and snapshotted into a room. */
export const QuizSchema = Schema.Struct({
  id: QuizIdSchema,
  title: QuizTitleSchema,
  questions: Schema.Array(QuizQuestionSchema).pipe(Schema.check(hasValidQuestionCount)),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
})
export type Quiz = typeof QuizSchema.Type

/** List-row projection of a quiz. */
export const QuizSummarySchema = Schema.Struct({
  id: QuizIdSchema,
  title: QuizTitleSchema,
  questionCount: Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  updatedAt: TimestampSchema,
})
export type QuizSummary = typeof QuizSummarySchema.Type

export function summarizeQuiz(quiz: Quiz): QuizSummary {
  return {
    id: quiz.id,
    title: quiz.title,
    questionCount: quiz.questions.length,
    updatedAt: quiz.updatedAt,
  }
}

/**
 * Turns an editor payload into stored questions, assigning ids. Kept pure so
 * the quiz Durable Object can use it inside a transaction.
 */
export function toQuizQuestions(
  input: QuizInput,
  makeQuestionId: () => string,
): ReadonlyArray<QuizQuestion> {
  return input.questions.map((question) => ({
    id: makeQuestionId(),
    text: question.text,
    choices: question.choices.map((text, index) => ({ index, text })),
    correctChoiceIndex: question.correctChoiceIndex,
    timeLimitSeconds: question.timeLimitSeconds,
  }))
}
