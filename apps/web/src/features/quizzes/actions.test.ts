import { toQuizQuestions } from '@openquiz/shared'
import type { Quiz } from '@openquiz/shared'
import { isNotFound } from '@tanstack/react-router'
import { beforeEach, expect, it, vi } from 'vite-plus/test'
import { getQuiz, updateQuiz } from '../../server/openquiz'
import { loadEditor, reloadDraft, saveDraft } from './actions'
import { fromQuiz, starterQuiz } from './draft'

vi.mock('../../server/openquiz', () => ({ getQuiz: vi.fn(), updateQuiz: vi.fn() }))
const quiz: Quiz = {
  id: 'quiz-1',
  ...starterQuiz,
  questions: toQuizQuestions(starterQuiz, () => 'q-1'),
  createdAt: 0,
  updatedAt: 0,
}
const draft = fromQuiz(quiz)
beforeEach(() => vi.resetAllMocks())

it('loads this id and only routes a missing quiz to the not-found screen', async () => {
  vi.mocked(getQuiz).mockResolvedValueOnce({ ok: true, value: { quiz } })
  expect(await loadEditor(quiz.id)).toMatchObject({ ok: true, value: { quiz } })
  expect(getQuiz).toHaveBeenCalledWith({ data: quiz.id })
  vi.mocked(getQuiz).mockResolvedValueOnce({
    ok: false,
    code: 'quiz_not_found',
    status: 404,
    message: 'Unknown quiz',
  })
  await expect(loadEditor('missing')).rejects.toSatisfy(isNotFound)
  vi.mocked(getQuiz).mockResolvedValueOnce({
    ok: false,
    code: 'internal',
    status: 500,
    message: 'Unavailable',
  })
  expect(await loadEditor(quiz.id)).toMatchObject({ ok: false, code: 'internal' })
})

it('does not POST bad fields; saves the trimmed, validated contract on retry', async () => {
  expect(await saveDraft(quiz.id, { ...draft, title: ' ' }, quiz.updatedAt)).toMatchObject({
    kind: 'invalid',
  })
  expect(updateQuiz).not.toHaveBeenCalled()
  vi.mocked(updateQuiz).mockResolvedValueOnce({ ok: true, value: { quiz } })
  expect(await saveDraft(quiz.id, { ...draft, title: ` ${draft.title} ` }, quiz.updatedAt)).toEqual(
    {
      kind: 'synced',
      quiz,
    },
  )
  expect(updateQuiz).toHaveBeenCalledWith({
    data: { quizId: quiz.id, quiz: starterQuiz, expectedUpdatedAt: quiz.updatedAt },
  })
})

it('surfaces both API errors and a disconnected server function as a failed save', async () => {
  vi.mocked(updateQuiz)
    .mockResolvedValueOnce({
      ok: false,
      code: 'quiz_not_found',
      status: 404,
      message: 'Unknown quiz',
    })
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
  expect(await saveDraft(quiz.id, draft, quiz.updatedAt)).toEqual({
    kind: 'failed',
    message: 'Save failed: Unknown quiz',
  })
  expect(await saveDraft(quiz.id, draft, quiz.updatedAt)).toMatchObject({ kind: 'failed' })
})

it('does not repeat a conflicting write and only omits the revision on explicit overwrite', async () => {
  vi.mocked(updateQuiz)
    .mockResolvedValueOnce({
      ok: false,
      code: 'quiz_conflict',
      status: 409,
      message: 'Changed elsewhere',
    })
    .mockResolvedValueOnce({ ok: true, value: { quiz } })
  expect(await saveDraft(quiz.id, draft, 123)).toEqual({ kind: 'conflict' })
  expect(updateQuiz).toHaveBeenCalledTimes(1)
  expect(updateQuiz).toHaveBeenLastCalledWith({
    data: { quizId: quiz.id, quiz: starterQuiz, expectedUpdatedAt: 123 },
  })
  expect(await saveDraft(quiz.id, draft, 'overwrite')).toEqual({ kind: 'synced', quiz })
  expect(updateQuiz).toHaveBeenLastCalledWith({ data: { quizId: quiz.id, quiz: starterQuiz } })
})

it('reports a missing or unreachable latest revision without leaving the editor', async () => {
  vi.mocked(getQuiz)
    .mockResolvedValueOnce({
      ok: false,
      code: 'quiz_not_found',
      status: 404,
      message: 'Unknown quiz',
    })
    .mockRejectedValueOnce(new TypeError('Disconnected'))
  expect(await reloadDraft(quiz.id)).toMatchObject({ kind: 'failed' })
  expect(await reloadDraft(quiz.id)).toMatchObject({ kind: 'failed' })
})
