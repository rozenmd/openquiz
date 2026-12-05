import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { capture } from '../screenshot'

const fixture = '/e2e/host.html'
async function sent(page: Page) {
  return page.evaluate(() => window.hostFixture.fake.sent.map((message) => message.type))
}

test('host follows authoritative views from an empty lobby to final scores', async ({
  page,
}, testInfo) => {
  await page.goto(`${fixture}?state=empty`)
  const start = page.getByRole('button', { name: 'Start', exact: true })
  await expect(start).toBeDisabled()
  const { origin } = new URL(page.url())
  await expect(page.getByRole('link', { name: 'Scan or open the join link' })).toHaveAttribute(
    'href',
    `${origin}/?code=046821`,
  )
  await page.evaluate(() => window.hostFixture.show('lobby'))
  await expect(start).toBeEnabled()
  await expect(page.getByRole('region', { name: 'Players' }).getByRole('listitem')).toHaveCount(6)
  await capture(page, testInfo, 'host-lobby')

  await start.dblclick()
  await page.evaluate(() => window.hostFixture.show('lobby'))
  await expect(page.getByRole('button', { name: 'Starting…' })).toBeDisabled()
  expect(await sent(page)).toEqual(['host.start'])

  await page.evaluate(() => window.hostFixture.show('question'))
  const tiles = page.getByRole('list', { name: 'Answers' }).getByRole('listitem')
  await expect(tiles).toHaveCount(4)
  await expect(page.getByRole('timer')).toBeVisible()
  await expect(page.getByText('3 of 6 answered')).toBeVisible()
  await expect(page.getByText('Correct answer')).toHaveCount(0)
  if (testInfo.project.name === 'desktop') {
    await expect(tiles.last()).toBeInViewport({ ratio: 1 })
  }
  await capture(page, testInfo, 'host-question')
  await page.getByRole('button', { name: 'Reveal answer' }).click()
  expect(await page.evaluate(() => window.hostFixture.fake.sent.at(-1))).toEqual({
    type: 'host.advance',
    expected: { phase: 'question', questionIndex: 0 },
  })
  await page.evaluate(() => window.hostFixture.show('reveal'))
  await expect(tiles.nth(1)).toContainText('Saturn')
  await expect(tiles.nth(1)).toContainText('3 answers')
  await expect(tiles.nth(1)).toContainText('Correct answer')
  await expect(tiles.last()).toContainText('0 answers')
  if (testInfo.project.name === 'desktop') {
    await expect(tiles.last()).toBeInViewport({ ratio: 1 })
  }
  await capture(page, testInfo, 'host-reveal')

  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.evaluate(() => window.hostFixture.show('leaderboard'))
  await expect(page.getByRole('table', { name: 'Top players' }).getByRole('row')).toHaveCount(6)
  await capture(page, testInfo, 'host-leaderboard')
  await page.getByRole('button', { name: 'Next question' }).click()
  await page.evaluate(() => window.hostFixture.show('question', 2))
  await expect(page.getByRole('heading', { name: 'Which star is closest to Earth?' })).toBeVisible()
  // The engine can advance question -> reveal without a host command.
  await page.evaluate(() => window.hostFixture.show('reveal', 2))
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.evaluate(() => window.hostFixture.show('leaderboard', 2))
  await page.getByRole('button', { name: 'Show final results' }).click()
  expect(await sent(page)).toEqual(['host.start', ...Array<string>(5).fill('host.advance')])
  await page.evaluate(() => window.hostFixture.show('final'))
  await expect(page.getByRole('row')).toHaveCount(7)
  await expect(page.getByRole('link', { name: 'Back to my quizzes' })).toHaveAttribute(
    'href',
    '/quizzes',
  )
  await expect(page.getByRole('button')).toHaveCount(0)
  await capture(page, testInfo, 'host-final')
})

test('lost connection keeps the last board locked until a fresh view', async ({ page }) => {
  await page.goto(`${fixture}?state=reconnecting`)
  const reveal = page.getByRole('button', { name: 'Reveal answer' })
  await expect(page.getByText('Reconnecting…')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Answers' })).toBeVisible()
  await expect(reveal).toBeDisabled()
  await page.evaluate(() => window.hostFixture.fake.connect())
  await expect(reveal).toBeDisabled()
  await page.evaluate(() => window.hostFixture.show('question'))
  await expect(reveal).toBeEnabled()
  await reveal.click()
  await page.evaluate(() => {
    window.hostFixture.fake.fail('wrong_phase', 'Wait for the next view.')
    window.hostFixture.show('question')
  })
  await expect(
    page.getByRole('status').filter({ hasText: 'Wait for the next view.' }),
  ).toBeVisible()
  await expect(reveal).toBeEnabled()
})

test('ending needs confirmation; cancel or Escape sends nothing', async ({ page }) => {
  await page.goto(fixture)
  const end = page.getByRole('button', { name: 'End game', exact: true })
  await end.click()
  const dialog = page.getByRole('dialog', { name: 'End game?' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(end).toBeFocused()
  await end.click()
  await dialog.getByRole('button', { name: 'Keep playing' }).click()
  expect(await sent(page)).toEqual([])
  await end.click()
  await dialog.getByRole('button', { name: 'End game' }).click()
  await expect(page.getByRole('button', { name: 'Ending…' })).toBeDisabled()
  expect(await sent(page)).toEqual(['host.end'])
})

test('counts down from the server clock, not the browser clock or a full new round', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2030-01-01T00:01:00Z'))
  await page.goto(`${fixture}?state=question`)
  const timer = page.getByRole('timer')
  await expect(timer).toContainText('12 seconds')
  await page.clock.fastForward(8000)
  await expect(timer).toContainText('4 seconds')
  // Late joins change the live denominator without restarting the deadline.
  await page.evaluate(() => {
    const { fake } = window.hostFixture
    if (fake.view?.role === 'host' && fake.view.phase === 'question') {
      fake.serverView({ ...fake.view, playerCount: 7 })
    }
  })
  await expect(page.getByText('3 of 7 answered')).toBeVisible()
  await page.evaluate(() => {
    const { fake } = window.hostFixture
    if (fake.view?.role === 'host' && fake.view.phase === 'question') {
      fake.serverView({ ...fake.view, answeredCount: 4 })
    }
  })
  await expect(page.getByText('4 of 7 answered')).toBeVisible()
  await page.clock.fastForward(4500)
  await expect(page.getByRole('status').filter({ hasText: 'Time’s up' })).toBeVisible()
  expect(await sent(page)).toEqual([])
})

for (const [state, heading] of [
  ['missing', 'Room not found'],
  ['forbidden', 'You’re not the host of this game'],
  ['ended', 'Game ended'],
] as const) {
  test(`terminal ${state} replaces the controls`, async ({ page }) => {
    await page.goto(`${fixture}?state=${state}`)
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button')).toHaveCount(0)
    await expect(page.getByText('Reconnecting…')).toHaveCount(0)
  })
}

test('read and operate every phase in a narrow or enlarged view', async ({ page }, testInfo) => {
  const phone = testInfo.project.name === 'phone'
  await page.setViewportSize({ width: phone ? 320 : 1280, height: phone ? 844 : 800 })
  await page.emulateMedia({ colorScheme: phone ? 'dark' : 'light', reducedMotion: 'reduce' })
  await page.goto(fixture)
  await page.getByRole('button', { name: 'Start', exact: true }).waitFor()
  if (!phone) {
    await page.evaluate(() => {
      document.documentElement.style.zoom = '2'
    })
  }
  for (const [phase, name] of [
    ['lobby', 'Start'],
    ['question', 'Reveal answer'],
    ['reveal', 'Next'],
    ['leaderboard', 'Next question'],
    ['final', 'Back to my quizzes'],
  ] as const) {
    await page.evaluate((next) => window.hostFixture.show(next), phase)
    const primary = page.getByRole(phase === 'final' ? 'link' : 'button', { name, exact: true })
    await expect(primary).toBeEnabled()
    await primary.focus()
    await expect(primary).toBeFocused()
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true)
    if (phase === 'final') {
      break
    }
    await page.keyboard.press('Enter')
    await expect(primary).not.toBeVisible()
  }
  expect(await sent(page)).toEqual(['host.start', 'host.advance', 'host.advance', 'host.advance'])
})

test('a silently ignored advance does not leave the same round locked', async ({ page }) => {
  await page.goto(`${fixture}?state=reveal`)
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await next.click()
  await expect(page.getByRole('button', { name: 'Advancing…' })).toBeDisabled()
  await expect(next).toBeEnabled()
  expect(await sent(page)).toEqual(['host.advance'])
})
