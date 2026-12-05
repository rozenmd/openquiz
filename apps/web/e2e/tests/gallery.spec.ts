import { expect, test } from '../fixtures'
import { capture } from '../screenshot'

test.beforeEach(async ({ page }) => {
  await page.goto('/gallery')
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true')
})

test('reveals answers to the player and shows shared ranks to the host', async ({
  page,
}, testInfo) => {
  const choices = page.getByRole('list', { name: 'Player answers' })
  const optionA = choices.getByRole('button', { name: /Option A/ })
  const optionB = choices.getByRole('button', { name: /Option B/ })
  await optionA.click()
  await expect(optionA).toHaveAttribute('aria-pressed', 'true')
  await expect(optionA.getByText('Selected', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reveal answer' }).click()
  for (const word of [
    optionB.getByText('Correct answer'),
    optionA.getByText('Your answer, incorrect'),
  ]) {
    await expect(word).toBeVisible()
    // A visually hidden announcement has a 1px box; these words are part of the tile face.
    expect((await word.boundingBox())?.height).toBeGreaterThan(10)
  }
  await expect(optionA).toBeDisabled()
  await expect(page.locator('#answers').getByRole('status')).toHaveText('The correct answer is B.')
  await expect(
    page.getByRole('list', { name: 'Last round' }).getByRole('button').first(),
  ).toBeDisabled()
  await expect(page.getByText('Reconnecting. Answers are paused.')).toBeVisible()
  const host = page.getByRole('list', { name: 'Host answers' })
  await expect(host.getByRole('listitem').nth(1)).toContainText('12 answers')
  await page.getByRole('checkbox', { name: 'Show answer counts' }).uncheck()
  await expect(host.getByRole('listitem').nth(1)).not.toContainText('12 answers')

  const rows = page.getByRole('table', { name: 'Leaderboard' }).getByRole('row')
  await expect(rows.nth(1).getByRole('cell').first()).toHaveText('1')
  await expect(rows.nth(2).getByRole('cell').first()).toHaveText('1')
  await expect(rows.nth(3).getByRole('cell').first()).toHaveText('3')
  await expect(rows.nth(2).getByRole('rowheader')).toHaveText('MaximilianMontgomery')
  await expect(page.locator('#players').getByText('MaximilianMontgomery')).toBeVisible()
  await expect(page.getByText('No scores yet')).toBeVisible()
  await expect(page.getByText('No players yet')).toBeVisible()
  await expect(
    page.locator('#status').getByRole('status').filter({ hasText: 'Incorrect answer.' }),
  ).toBeVisible()
  await expect(page.locator('#status').getByRole('alert')).toHaveText(
    'Room closed. Join a new game.',
  )
  await capture(page, testInfo, 'gallery')
})

test('restores the prefilled nickname when edits are discarded before saving', async ({ page }) => {
  const nickname = page.getByRole('textbox', { name: 'Nickname' })
  await expect(nickname).toHaveValue('Ada')
  await nickname.fill('Mira')
  await page.getByRole('button', { name: 'Discard changes' }).click()
  const dialog = page.getByRole('dialog', { name: 'Discard nickname changes?' })
  await dialog.getByRole('button', { name: 'Discard changes' }).click()
  await expect(dialog).toBeHidden()
  await expect(nickname).toHaveValue('Ada')
})

test('keeps draft text until discard is confirmed', async ({ page }) => {
  const nickname = page.getByRole('textbox', { name: 'Nickname' })
  await nickname.fill('Mira')
  await page.getByRole('button', { name: 'Save nickname' }).click()
  await nickname.fill('Draft')
  const trigger = page.getByRole('button', { name: 'Discard changes', exact: true })
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Discard nickname changes?' })
  const cancel = dialog.getByRole('button', { name: 'Cancel' })
  const confirm = dialog.getByRole('button', { name: 'Discard changes' })
  await expect(dialog).toHaveAccessibleDescription('Your unsaved nickname will be lost.')
  await expect(cancel).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(cancel).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  await expect(nickname).toHaveValue('Draft')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  await expect(nickname).toHaveValue('Mira')
  await expect(page.locator('#buttons').getByRole('status')).toHaveText('Changes discarded.')
  await expect(page.getByRole('button', { name: 'Saving' })).toBeDisabled()
})

test('accepts grouped codes and keeps inline errors attached to their fields', async ({ page }) => {
  const joinCode = page.getByRole('textbox', { name: 'Join code' })
  await expect(joinCode).toHaveAttribute('name', 'code')
  const codeDisplay = page.locator('#screens').getByText('482', { exact: true })
  const displaySize = await codeDisplay.evaluate((el) => getComputedStyle(el).fontSize)
  await expect(joinCode).toHaveCSS('font-size', displaySize)
  expect(Number.parseFloat(displaySize)).toBeGreaterThanOrEqual(40)
  await joinCode.fill('12ab34')
  await expect(joinCode).toHaveValue('1234')
  await joinCode.fill('482 913')
  await expect(joinCode).toHaveValue('482913')
  const roomCode = page.getByRole('textbox', { name: 'Room code' })
  await expect(roomCode).toHaveAttribute('name', 'roomCode')
  await expect(roomCode).toHaveAttribute('aria-invalid', 'true')
  await expect(roomCode).toHaveAccessibleDescription('Enter all six digits.')
  await expect(roomCode).toHaveValue('482')
  await roomCode.fill('123 456')
  await expect(roomCode).not.toHaveAttribute('aria-invalid')
  await expect(roomCode).toHaveValue('123456')
})

test('shows the final seconds without animation and restarts an ended countdown', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('combobox', { name: 'Round duration' }).selectOption('5')
  await page.getByRole('button', { name: 'Restart timer' }).click()
  const timer = page.getByRole('timer', { name: 'Time remaining' })
  await expect(timer.getByText('Final seconds')).toBeVisible()
  await expect(page.getByRole('timer', { name: 'Ended round' })).toContainText('0 seconds')
  await expect(page.getByText('Time’s up', { exact: true }).last()).toBeVisible()
  await page.getByRole('combobox', { name: 'Round duration' }).selectOption('60')
  await page.getByRole('button', { name: 'Restart timer' }).click()
  await expect(timer).not.toContainText('Final seconds')
})
