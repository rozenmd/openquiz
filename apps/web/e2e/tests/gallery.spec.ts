import { expect, test } from '../fixtures'
import { capture } from '../screenshot'

test('gallery renders components and answer states', async ({ page }, testInfo) => {
  await page.goto('/gallery')
  await expect(page.getByRole('heading', { name: 'Gallery', level: 1 })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true')

  const optionA = page.getByRole('button', { name: /Option A/ }).first()
  const optionB = page.getByRole('button', { name: /Option B/ }).first()

  await optionA.click()
  await expect(optionA).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'Reveal answer' }).click()
  await expect(optionB).toContainText('Correct answer')
  await expect(optionA).toContainText('incorrect')

  const joinCode = page.getByRole('textbox', { name: 'Join code' })
  await joinCode.fill('12ab34')
  await expect(joinCode).toHaveValue('1234')
  await joinCode.fill('482 913')
  await expect(joinCode).toHaveValue('482913')

  await expect(page.getByRole('timer').first()).toBeVisible()
  await expect(page.getByText('Time’s up')).toBeVisible()

  const invalidNickname = page.getByRole('textbox', { name: 'Nickname' }).nth(1)
  await expect(invalidNickname).toHaveAttribute('aria-invalid', 'true')
  await expect(invalidNickname).toHaveAttribute('aria-describedby', /-error$/)

  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  await capture(page, testInfo, 'gallery')
})
