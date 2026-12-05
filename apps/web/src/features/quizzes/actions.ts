import { notFound } from '@tanstack/react-router'
import { getQuiz, updateQuiz } from '../../server/openquiz'
import { validateDraft } from './draft'
import type { Draft } from './draft'

export async function loadEditor(quizId: string) {
  const result = await getQuiz({ data: quizId })
  if (!result.ok && (result.code === 'quiz_not_found' || result.code === 'not_found')) {
    notFound({ throw: true })
  }
  return result
}

export async function saveDraft(quizId: string, draft: Draft) {
  const validation = validateDraft(draft)
  if (!validation.ok) {
    return { kind: 'invalid' as const, errors: validation.errors }
  }
  try {
    const result = await updateQuiz({ data: { quizId, quiz: validation.input } })
    return result.ok
      ? { kind: 'saved' as const, quiz: result.value.quiz }
      : { kind: 'failed' as const, message: `Save failed: ${result.message}` }
  } catch {
    return { kind: 'failed' as const, message: 'Save failed. Check your connection and try again.' }
  }
}
