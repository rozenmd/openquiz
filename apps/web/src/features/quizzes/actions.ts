import type { Quiz } from '@openquiz/shared'
import { notFound } from '@tanstack/react-router'
import { getQuiz, updateQuiz } from '../../server/openquiz'
import { validateDraft } from './draft'
import type { Draft, FieldErrors } from './draft'

export async function loadEditor(quizId: string) {
  const result = await getQuiz({ data: quizId })
  if (!result.ok && (result.code === 'quiz_not_found' || result.code === 'not_found')) {
    notFound({ throw: true })
  }
  return result
}

export type DraftResult =
  | { kind: 'synced'; quiz: Quiz }
  | { kind: 'invalid'; errors: FieldErrors }
  | { kind: 'failed'; message: string }
  | { kind: 'conflict' }

export async function saveDraft(
  quizId: string,
  draft: Draft,
  revision: number | 'overwrite',
): Promise<DraftResult> {
  const validation = validateDraft(draft)
  if (!validation.ok) {
    return { kind: 'invalid', errors: validation.errors }
  }
  try {
    const draftInput = { quizId, quiz: validation.input }
    const data =
      revision === 'overwrite' ? draftInput : { ...draftInput, expectedUpdatedAt: revision }
    const result = await updateQuiz({ data })
    if (result.ok) {
      return { kind: 'synced', quiz: result.value.quiz }
    }
    if (result.code === 'quiz_conflict') {
      return { kind: 'conflict' }
    }
    return { kind: 'failed', message: `Save failed: ${result.message}` }
  } catch {
    return { kind: 'failed', message: 'Save failed. Check your connection and try again.' }
  }
}

/** Unlike the route loader, a failed reload must not replace a local draft with a 404. */
export async function reloadDraft(quizId: string): Promise<DraftResult> {
  try {
    const result = await getQuiz({ data: quizId })
    return result.ok
      ? { kind: 'synced', quiz: result.value.quiz }
      : { kind: 'failed', message: `Reload failed: ${result.message}` }
  } catch {
    return { kind: 'failed', message: 'Reload failed. Check your connection and try again.' }
  }
}
