import type { Page } from '@playwright/test'
import { expect, needsLocalWorkers, test } from '../fixtures'
import { capture } from '../screenshot'

const serverFunctions = '**/_serverFn/**'

// The spec edits the host's real quiz library, so only ever run it against the
// local dev Workers. A deployed web Preview reaches the production API.
test.skip(({ baseURL }) => needsLocalWorkers(baseURL), 'Requires the local dev web and API workers')

async function holdRequests(page: Page, method: 'GET' | 'POST', outcome: 'resume' | 'interrupt') {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(serverFunctions, async (route) => {
    if (route.request().method() === method) {
      await gate
      if (outcome === 'interrupt') {
        await route.abort()
        return
      }
    }
    await route.fallback()
  })
  return () => release?.()
}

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
  const finishSave = await holdRequests(page, 'POST', 'resume')
  await page.getByRole('button', { name: 'Save changes' }).click()
  try {
    await page.getByRole('link', { name: 'Your quizzes' }).click()
    await expect(page.getByText('Saving…', { exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  } finally {
    finishSave()
  }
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
  const finishDelete = await holdRequests(page, 'POST', 'resume')
  await dialog.getByRole('button', { name: 'Delete quiz' }).click()
  try {
    const title = page.getByRole('link', { name: 'Around the world' })
    await expect(title).toBeDisabled()
    await expect(title).not.toHaveAttribute('href', /./)
  } finally {
    finishDelete()
  }
  await expect(page.getByText('No quizzes yet')).toBeVisible()
  await capture(page, info, 'quiz-library-empty')
})

test('keeps input after a failed save and guards discarding it', async ({ page }) => {
  await newQuiz(page)
  const title = page.getByLabel('Quiz title')
  await title.fill('A draft')
  const finish = await holdRequests(page, 'POST', 'interrupt')
  await page.getByRole('button', { name: 'Save changes' }).click()
  try {
    await expect(page.getByText('Saving…', { exact: true })).toBeVisible()
    await expect(title).toBeDisabled()
    await page.getByRole('link', { name: 'Your quizzes' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  } finally {
    finish()
  }
  await expect(page.getByText(/Save failed/)).toBeVisible()
  await expect(title).toHaveValue('A draft')
  await page.getByRole('dialog').getByRole('button', { name: 'Discard changes' }).click()
  await expect(page.getByRole('link', { name: 'A draft' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New quiz' })).toBeVisible()
})

function clickSave(tab: Page) {
  return tab.getByRole('button', { name: 'Save changes' }).click()
}

function expectSaved(tab: Page) {
  return expect(tab.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible()
}

test('protects the stale tab’s draft until the host reloads or overwrites', async ({
  page,
  context,
}, info) => {
  test.slow()
  await newQuiz(page)
  // Both tabs use the same browser context (and therefore the same host cookie).
  const other = await context.newPage()
  await other.goto(page.url())
  const title = other.getByLabel('Quiz title')
  await expect(title).toBeEditable({ timeout: 20_000 })

  await page.bringToFront()
  await page.getByLabel('Quiz title').fill('Shapes')
  await page.getByRole('button', { name: 'Add question' }).click()
  await page.getByLabel('Question text').fill('Which shape has four equal sides?')
  await page.getByRole('textbox', { name: 'Choice A' }).fill('Square')
  await page.getByRole('textbox', { name: 'Choice B' }).fill('Triangle')
  await page.getByRole('radio', { name: 'Choice A is correct' }).check()
  await clickSave(page)
  await expectSaved(page)

  await other.bringToFront()
  await title.fill('My draft')
  await clickSave(other)
  const conflict = other.getByRole('region', { name: 'Conflicting changes' })
  const reload = conflict.getByRole('button', { name: 'Reload latest' })
  const dialog = other.getByRole('dialog')
  await expect(reload).toBeFocused()
  await expect(title).toHaveValue('My draft')
  await expect(other.getByRole('button', { name: /Question 2/ })).toHaveCount(0)
  await capture(other, info, 'quiz-save-conflict')
  await reload.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await other.keyboard.press('Escape')
  await expect(reload).toBeFocused()
  await expect(title).toHaveValue('My draft')
  await reload.click()
  await dialog.getByRole('button', { name: 'Discard edits and reload' }).click()
  await expectSaved(other)
  await expect(title).toHaveValue('Shapes')
  await expect(other.getByRole('button', { name: /Question 2.*four equal sides/ })).toBeVisible()

  // A second save in the original tab uses its returned revision, not the first load's.
  await page.bringToFront()
  await page.getByLabel('Quiz title').fill('Newer title')
  await clickSave(page)
  await expectSaved(page)
  await other.bringToFront()
  await title.fill('My shapes')
  await clickSave(other)
  await expect(conflict).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Quiz title')).toHaveValue('Newer title')
  await expect(title).toHaveValue('My shapes')
  await conflict.getByRole('button', { name: 'Overwrite with mine' }).click()
  await dialog.getByRole('button', { name: 'Overwrite with mine' }).click()
  await expectSaved(other)
  await expect(conflict).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Quiz title')).toHaveValue('My shapes')
  await expect(page.getByRole('button', { name: /Question 2.*four equal sides/ })).toBeVisible()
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
  const finish = await holdRequests(page, 'GET', 'interrupt')
  await page.getByRole('link', { name: 'Your quizzes' }).press('Enter')
  try {
    await expect(page.getByText('Loading…', { exact: true })).toBeVisible()
  } finally {
    finish()
  }
  await expect(page.getByText('Could not load quizzes.', { exact: true })).toBeVisible()
  await expect(page.getByText('No quizzes yet')).toHaveCount(0)
  await page.unroute(serverFunctions)
  await page.getByRole('button', { name: 'Try again' }).press('Enter')
  await expect(page.getByRole('link', { name: 'Untitled quiz (sample)' })).toBeVisible()
})
