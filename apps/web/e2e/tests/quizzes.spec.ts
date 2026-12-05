import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { capture } from '../screenshot'

async function newQuiz(page: Page) {
  await page.goto('/quizzes')
  await page.getByRole('button', { name: 'New quiz' }).click()
  await expect(page).toHaveURL(/\/quizzes\/[^/]+$/)
  await expect(page.getByLabel('Quiz title')).toBeEditable()
}

// Each browser context gets its own host library through the real httpOnly cookie.
// These tests don't seed the API or replace the route loaders/server functions.
test('authors questions, validates fields, reorders and saves them', async ({ page }, info) => {
  test.slow()
  await newQuiz(page)
  const title = page.getByLabel('Quiz title')
  const text = page.getByLabel('Question text')
  const choice = (letter: string) =>
    page.getByRole('textbox', { name: `Choice ${letter}`, exact: true })
  const save = page.getByRole('button', { name: 'Save changes' })
  const time = page.getByLabel('Time limit (seconds)')
  await expect(save).toBeDisabled()
  await title.fill('Planet quiz')
  await text.fill('Which planet is closest to the Sun?')
  await choice('A').fill('Mercury')
  await choice('B').fill('Mars')
  await page.getByRole('button', { name: 'Add choice' }).click()
  await choice('C').fill('Venus')
  await page.getByRole('button', { name: 'Add choice' }).click()
  await choice('D').fill('Earth')
  await expect(page.getByRole('button', { name: 'Add choice' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove choice C' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveAccessibleName(/choice C.*Venus/)
  await dialog.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(choice('C')).toHaveValue('Earth')
  await page.getByRole('radio', { name: 'Choice A is correct' }).check()
  await time.fill('35')

  await page.getByRole('button', { name: 'Add question' }).click()
  await expect(text).toBeFocused()
  await time.fill('3')
  await save.click()
  await expect(text).toBeFocused()
  await expect(text).toHaveAccessibleDescription(/Enter a question/)
  await expect(choice('A')).toHaveAccessibleDescription(/Enter a choice/)
  await expect(time).toHaveAccessibleDescription(/whole number/)
  await expect(page.getByRole('radio').first()).toHaveAccessibleDescription(
    /Select the correct answer/,
  )
  await capture(page, info, 'quiz-validation')
  await text.fill('Which planet has the most prominent rings?')
  await choice('A').fill('Neptune')
  await choice('B').fill('Saturn')
  await time.fill('45')
  await page.getByRole('radio', { name: 'Choice B is correct' }).check()
  await page.getByRole('button', { name: 'Move up' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Question 1', exact: true })).toBeFocused()

  await page.getByRole('button', { name: 'Add question' }).click()
  await page.getByRole('button', { name: 'Remove question' }).click()
  await expect(dialog).toHaveAccessibleName('Remove question 3?')
  await dialog.getByRole('button', { name: 'Remove question' }).click()
  await page.getByRole('link', { name: 'Your quizzes' }).click()
  await expect(dialog).toHaveAccessibleName('Discard unsaved changes?')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Your quizzes' })).toBeFocused()
  await save.click()
  await expect(
    page.getByRole('status', { exact: true }).filter({ hasText: /^Saved$/ }),
  ).toBeVisible()

  await page.reload()
  await expect(title).toHaveValue('Planet quiz')
  await expect(text).toHaveValue('Which planet has the most prominent rings?')
  await expect(time).toHaveValue('45')
  await expect(page.getByRole('radio', { name: 'Choice B is correct' })).toBeChecked()
  await page.getByRole('button', { name: /Question 2/ }).click()
  await expect(text).toHaveValue('Which planet is closest to the Sun?')
  await expect(choice('C')).toHaveValue('Earth')
  await expect(time).toHaveValue('35')
  await capture(page, info, 'quiz-editor')
})

test('lists, starts and deletes a quiz after confirmation', async ({ page }, info) => {
  test.slow()
  await newQuiz(page)
  await page.getByLabel('Quiz title').fill('Around the world')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Your quizzes' }).click()
  await expect(page.getByRole('link', { name: 'Around the world' })).toBeVisible()
  await expect(page.getByText('1 question', { exact: true })).toBeVisible()
  await expect(page.locator('time')).toHaveAttribute('datetime', /T/)
  await capture(page, info, 'quiz-library')
  await page.getByRole('button', { name: 'Start game' }).click()
  await expect(page).toHaveURL(/\/host\/\d{6}$/)
  await page.goto('/quizzes')
  const remove = page.getByRole('button', { name: 'Delete', exact: true })
  await expect(remove).toBeEnabled({ timeout: 15_000 })
  await remove.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Delete “Around the world”?' })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  await page.keyboard.press('Enter')
  await capture(page, info, 'quiz-delete-confirmation')
  await dialog.getByRole('button', { name: 'Delete quiz' }).click()
  await expect(page.getByText('No quizzes yet')).toBeVisible()
  await capture(page, info, 'quiz-library-empty')
})

test('keeps input after a failed save and guards discarding it', async ({ page }) => {
  await newQuiz(page)
  const title = page.getByLabel('Quiz title')
  await title.fill('A draft')
  // Interrupt one browser-to-web request only; no fake success response.
  let resume: (() => void) | undefined
  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })
  await page.route('**/*', async (route) => {
    if (route.request().method() === 'POST') {
      await gate
      await route.abort()
    } else {
      await route.fallback()
    }
  })
  await page.getByRole('button', { name: 'Save changes' }).click()
  try {
    await expect(page.getByText('Saving…', { exact: true })).toBeVisible()
    await expect(title).toBeDisabled()
  } finally {
    resume?.()
  }
  await expect(page.getByText(/Save failed/)).toBeVisible()
  await expect(title).toHaveValue('A draft')
  await page.getByRole('link', { name: 'Your quizzes' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Discard changes' }).click()
  await expect(page.getByRole('link', { name: 'A draft' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New quiz' })).toBeVisible()
})

test('shows a missing quiz without presenting an empty editor', async ({ page }) => {
  const response = await page.goto('/quizzes/missing-quiz')
  expect(response?.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'Quiz not found' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Your quizzes' })).toBeVisible()
  await expect(page.getByLabel('Quiz title')).toHaveCount(0)
})

async function expectNoPageOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true)
}

test('wraps quiz content on narrow and enlarged screens', async ({ page }, info) => {
  test.slow()
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  // CSS zoom enlarges the actual layout, not only the screenshot pixels.
  const desktop = info.project.name === 'desktop'
  if (!desktop) {
    await page.setViewportSize({ width: 320, height: 720 })
  }
  await newQuiz(page)
  if (desktop) {
    await page.addStyleTag({ content: 'html { zoom: 2; }' })
  }
  const longTitle = 'M'.repeat(100)
  const longText = 'Blue'.repeat(60)
  await page.getByLabel('Quiz title').fill(longTitle)
  await page.getByLabel('Question text').fill(longText)
  await page.getByRole('button', { name: 'Question 1', exact: true }).press('Enter')
  await expect(page.getByText(longText, { exact: true })).toBeVisible()
  await expectNoPageOverflow(page)
  await page.getByRole('button', { name: 'Save changes' }).press('Enter')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Your quizzes' }).press('Enter')
  await expect(page.getByRole('link', { name: longTitle })).toBeVisible()
  await expectNoPageOverflow(page)
  await page.getByRole('button', { name: 'Delete', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expectNoPageOverflow(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeFocused()
})

test('retries a failed library load without showing an empty library', async ({ page }) => {
  await newQuiz(page)
  let resume: (() => void) | undefined
  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })
  const boundary = '**/_serverFn/**'
  await page.route(boundary, async (route) => {
    await gate
    await route.abort()
  })
  await page.getByRole('link', { name: 'Your quizzes' }).press('Enter')
  try {
    await expect(page.getByText('Loading…', { exact: true })).toBeVisible()
  } finally {
    resume?.()
  }
  await expect(page.getByText('Could not load quizzes.', { exact: true })).toBeVisible()
  await expect(page.getByText('No quizzes yet')).toHaveCount(0)
  await page.unroute(boundary)
  await page.getByRole('button', { name: 'Try again' }).press('Enter')
  await expect(page.getByRole('link', { name: 'Untitled quiz (sample)' })).toBeVisible()
})
