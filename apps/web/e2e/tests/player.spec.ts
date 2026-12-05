import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { playerGame, playerViews } from '../player-scenes'
import type { PlayerViewScene } from '../player-scenes'

const fixtureUrl = '/e2e/player?scene='
const nickname = playerViews.lobby.nickname
const nicknameField = (page: Page) => page.getByRole('textbox', { name: 'Nickname' })
const joinButton = (page: Page) => page.getByRole('button', { name: 'Join game' })
const option = (page: Page, text: string) => page.getByRole('button', { name: new RegExp(text) })
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true, level: 1 })
const sent = (page: Page) => page.evaluate(() => window.playerFixture.sent())
const view = (page: Page, scene: PlayerViewScene) =>
  page.evaluate((key) => window.playerFixture.view(key), scene)

async function press(control: Locator, touch: boolean) {
  if (touch) {
    await control.tap()
  } else {
    await control.click()
  }
}

// Check actual geometry (not Tailwind class names) in each configured viewport.
async function checkHitTarget(page: Page, control: Locator) {
  await expect(control).toBeVisible()
  const box = await control.boundingBox()
  if (!box) {
    throw new Error('Expected a visible control')
  }
  expect(box.width).toBeGreaterThanOrEqual(48)
  expect(box.height).toBeGreaterThanOrEqual(48)
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  return box
}

test('real join page accepts six digits and preserves a leading zero from the invite', async ({
  page,
}, info) => {
  await page.goto('/')
  const field = page.getByRole('textbox', { name: /code/i })
  await expect(field).toHaveValue('')
  await expect(field).toHaveAttribute('inputmode', 'numeric')
  await checkHitTarget(page, field)
  const button = page.getByRole('button', { name: 'Continue' })
  await checkHitTarget(page, button)
  await field.fill('12x')
  await expect(field).toHaveValue('12')
  await press(button, info.project.name === 'phone')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await page.goto('/?code=012345')
  await expect(field).toHaveValue('012345')
})

test('a player joins, answers once, sees their result and finishes', async ({ page }, info) => {
  const touch = info.project.name === 'phone'
  await page.goto(fixtureUrl + 'nickname')
  const field = nicknameField(page)
  await checkHitTarget(page, field)
  await field.fill(nickname)
  await press(joinButton(page), touch)
  const playerToken = await page.evaluate(() => window.playerFixture.token())
  const join = { type: 'player.join', nickname, playerToken }
  await expect.poll(() => sent(page)).toEqual([join])
  await view(page, 'lobby')
  await expect(heading(page, `You’re in, ${nickname}`)).toBeVisible()
  await view(page, 'question')
  await expect(heading(page, playerViews.question.question.text)).toBeVisible()
  await expect(page.getByText('Question 2 of 5', { exact: true })).toBeVisible()
  const targets = []
  for (const { text } of playerViews.question.question.choices) {
    targets.push(await checkHitTarget(page, option(page, text)))
  }
  // The bottom row occupies the available thumb area instead of clustering below the prompt.
  const bottom = Math.max(...targets.map((target) => target.y + target.height))
  expect(bottom).toBeGreaterThan(page.viewportSize()!.height * 0.8)
  expect(bottom).toBeLessThanOrEqual(page.viewportSize()!.height)
  const mercury = option(page, 'Mercury')
  await press(mercury, touch)
  await expect(page.getByText('Sending answer…', { exact: true })).toBeVisible()
  await expect(mercury).toBeDisabled()
  // A real second input at the original coordinates bypasses Playwright's waiting
  // for enabled controls. It must never submit a second command.
  const target = targets[1]!
  const x = target.x + target.width / 2
  const y = target.y + target.height / 2
  if (touch) {
    await page.touchscreen.tap(x, y)
  } else {
    await page.mouse.click(x, y)
  }
  await view(page, 'confirmed')
  await expect(page.getByText('Answer locked in', { exact: true })).toBeVisible()
  await expect(mercury).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(() => sent(page))
    .toEqual([join, { type: 'player.answer', questionIndex: 1, choiceIndex: 1 }])
  await view(page, 'correct')
  await expect(heading(page, 'Correct!')).toBeVisible()
  for (const [scene, title] of [
    ['leaderboard', 'Leaderboard'],
    ['final', 'Final results'],
  ] as const) {
    await view(page, scene)
    await expect(heading(page, title)).toBeVisible()
    const self = page.getByRole('row').filter({ has: page.getByText('You', { exact: true }) })
    await expect(self.getByRole('cell', { name: '2', exact: true })).toBeVisible()
    const score = self.getByRole('cell', { name: '1,480', exact: true })
    await expect(score).toBeVisible()
    const lines = await score.evaluate((cell) => {
      const range = document.createRange()
      range.selectNodeContents(cell)
      return range.getClientRects().length
    })
    expect(lines).toBe(1)
  }
  await expect(page.getByRole('link', { name: 'Join another game' })).toHaveAttribute('href', '/')
})

test('expired questions block answers; reveals distinguish wrong from missing', async ({
  page,
}) => {
  await page.goto(fixtureUrl + 'expired')
  await expect(heading(page, playerViews.question.question.text)).toBeVisible()
  for (const { text } of playerViews.question.question.choices) {
    await expect(option(page, text)).toBeDisabled()
  }
  await view(page, 'noAnswer')
  await expect(heading(page, 'No answer')).toBeVisible()
  await view(page, 'wrong')
  await expect(heading(page, 'Not quite')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Mercury' })).toContainText(
    'Correct answer',
  )
  await expect(page.getByRole('listitem').filter({ hasText: 'Venus' })).toContainText(
    'Your answer, incorrect',
  )
  await expect(page.getByText('Mercury', { exact: true })).toBeVisible()
  expect(await sent(page)).toEqual([])
})

test('a nickname rejection permits a corrected join', async ({ page }) => {
  await page.goto(fixtureUrl + 'nickname')
  await expect(nicknameField(page)).toBeVisible()
  const playerToken = await page.evaluate(() => window.playerFixture.token())
  await nicknameField(page).fill('Cleo')
  await joinButton(page).click()
  await page.evaluate(() =>
    window.playerFixture.fail('nickname_taken', 'That nickname is already taken.'),
  )
  await expect(nicknameField(page)).toHaveAttribute('aria-invalid', 'true')
  await nicknameField(page).fill(nickname)
  await joinButton(page).click()
  await expect
    .poll(() => sent(page))
    .toEqual(
      ['Cleo', nickname].map((name) => ({
        type: 'player.join',
        nickname: name,
        playerToken,
      })),
    )
})

test('restored seat rejoins with its saved token; unknown seat can join afresh', async ({
  page,
}) => {
  await page.goto(fixtureUrl + 'restore')
  const saved = 'b'.repeat(64)
  await expect.poll(() => sent(page)).toEqual([{ type: 'player.rejoin', playerToken: saved }])
  expect(await page.evaluate(() => window.playerFixture.token())).toBe(saved)
  await page.evaluate(() =>
    window.playerFixture.terminate('player_unknown', 'That seat no longer exists.'),
  )
  await expect(
    page.getByText('Your saved place is no longer available. Choose a nickname.'),
  ).toBeVisible()
  expect(
    await page.evaluate(
      (code) => sessionStorage.getItem(`openquiz:player:${code}`),
      playerGame.joinCode,
    ),
  ).toBeNull()
  await nicknameField(page).fill(nickname)
  await joinButton(page).click()
  const [rejoin, join] = await sent(page)
  expect(rejoin).toEqual({ type: 'player.rejoin', playerToken: saved })
  expect(join).toEqual({ type: 'player.join', nickname, playerToken: expect.any(String) })
  expect(join).not.toMatchObject({ playerToken: saved })
  await view(page, 'lobby')
  await expect(heading(page, `You’re in, ${nickname}`)).toBeVisible()
  // The new seat survives a page reload and does not submit another nickname.
  await page.goto(fixtureUrl + 'nickname')
  await expect
    .poll(() => sent(page))
    .toEqual([
      {
        type: 'player.rejoin',
        playerToken: join?.type === 'player.join' ? join.playerToken : null,
      },
    ])
})

test('losing transport preserves the current question but blocks submissions', async ({ page }) => {
  await page.goto(fixtureUrl + 'reconnect')
  const question = heading(page, playerViews.question.question.text)
  await expect(question).toBeVisible()
  await expect(option(page, 'Mercury')).toBeDisabled()
  await page.evaluate(() => {
    window.playerFixture.reconnect()
    window.playerFixture.view('question')
  })
  await expect(question).toBeVisible()
  await expect(option(page, 'Mercury')).toBeEnabled()
  expect(await sent(page)).toEqual([])
})

test('a closed answer window locks the pending choice without treating it as accepted', async ({
  page,
}) => {
  await page.goto(fixtureUrl + 'question')
  await option(page, 'Mercury').click()
  await expect(page.getByText('Sending answer…', { exact: true })).toBeVisible()
  await page.evaluate(() =>
    window.playerFixture.fail('question_closed', 'The answer window has closed.'),
  )
  await expect(page.getByText('Answers are closed', { exact: true })).toBeVisible()
  await expect(option(page, 'Venus')).toBeDisabled()
  await expect(page.getByText('Answer locked in', { exact: true })).toHaveCount(0)
  expect(await sent(page)).toEqual([{ type: 'player.answer', questionIndex: 1, choiceIndex: 1 }])
})

test('keyboard-only player can join, answer, and leave the final screen', async ({ page }) => {
  await page.goto(fixtureUrl + 'nickname')
  await expect(nicknameField(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(nicknameField(page)).toBeFocused()
  await page.keyboard.type(nickname)
  await page.keyboard.press('Tab')
  await expect(joinButton(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => sent(page)).toMatchObject([{ type: 'player.join', nickname }])
  await view(page, 'question')
  await expect(heading(page, playerViews.question.question.text)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(option(page, 'Venus')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(option(page, 'Mercury')).toBeFocused()
  await page.keyboard.press('Space')
  await expect
    .poll(() => sent(page))
    .toMatchObject([
      { type: 'player.join' },
      { type: 'player.answer', questionIndex: 1, choiceIndex: 1 },
    ])
  await view(page, 'final')
  await expect(heading(page, 'Final results')).toBeVisible()
  await page.keyboard.press('Tab')
  const leave = page.getByRole('link', { name: 'Join another game' })
  await expect(leave).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/$/)
})

test('player views reflow at 320 CSS pixels, with reduced motion and system theme', async ({
  page,
}, info) => {
  const phone = info.project.name === 'phone'
  const theme = phone ? 'light' : 'dark'
  if (phone) {
    await page.setViewportSize({ width: 320, height: 800 })
  } else {
    // Layout and pixel density of a 640×800 desktop viewport at doubled zoom.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      mobile: false,
      width: 320,
      height: 400,
      deviceScaleFactor: 2,
    })
  }
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
  await page.goto(fixtureUrl + 'nickname')
  await expect(nicknameField(page)).toBeVisible()
  expect(await page.evaluate(() => window.innerWidth)).toBe(320)
  if (!phone) {
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2)
  }
  async function checkLayout(scene: string) {
    const issues = await page.evaluate(() => {
      const problems: Array<string> = []
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
        problems.push('Horizontal scrolling required')
      }
      for (const control of document.querySelectorAll('input,button,a[href]')) {
        const box = control.getBoundingClientRect()
        const label = control.textContent || control.tagName
        if (box.width < 48 || box.height < 48) {
          problems.push(`${label}: under 48px`)
        }
        if (box.left < 0 || box.right > window.innerWidth) {
          problems.push(`${label}: outside viewport`)
        }
      }
      return problems
    })
    expect(issues, scene).toEqual([])
  }
  await checkLayout('nickname')
  for (const scene of [
    'lobby',
    'question',
    'confirmed',
    'expired',
    'wrong',
    'correct',
    'noAnswer',
    'leaderboard',
    'final',
  ] as const) {
    await view(page, scene)
    // Wait for this specific view's text, not a stale heading from the previous render.
    const labels = {
      lobby: `You’re in, ${nickname}`,
      question: playerViews.question.question.text,
      confirmed: 'Answer locked in',
      expired: 'Time’s up',
      wrong: 'Not quite',
      correct: 'Correct!',
      noAnswer: 'No answer',
      leaderboard: 'Leaderboard',
      final: 'Final results',
    }
    await expect(page.getByText(labels[scene], { exact: true })).toBeVisible()
    await checkLayout(scene)
    if (scene === 'question') {
      const a = option(page, 'Mercury')
      const seconds = await a.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).transitionDuration),
      )
      expect(seconds).toBeLessThanOrEqual(0.001)
      const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
      const original = await bg()
      await page.emulateMedia({
        colorScheme: theme === 'dark' ? 'light' : 'dark',
        reducedMotion: 'reduce',
      })
      await expect.poll(bg).not.toBe(original)
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    }
  }
})

for (const scene of ['lateQuestion', 'lateReveal', 'lateLeaderboard'] as const) {
  test(`fresh seat joins the active phase: ${scene}`, async ({ page }) => {
    await page.goto(fixtureUrl + scene)
    await nicknameField(page).fill(nickname)
    await joinButton(page).click()
    const join = {
      type: 'player.join',
      nickname,
      playerToken: await page.evaluate(() => window.playerFixture.token()),
    }
    await expect.poll(() => sent(page)).toEqual([join])
    if (scene === 'lateQuestion') {
      await expect(heading(page, playerViews.question.question.text)).toBeVisible()
      // The server deadline is already partly elapsed (15 seconds left of a 30s round).
      await expect(page.getByRole('timer')).toContainText(/(?:^|\D)(?:1[0-5]|[1-9]) seconds/)
      await option(page, 'Mercury').click()
      await expect
        .poll(() => sent(page))
        .toEqual([join, { type: 'player.answer', questionIndex: 1, choiceIndex: 1 }])
    } else {
      await expect(
        heading(page, scene === 'lateReveal' ? 'No answer' : 'Leaderboard'),
      ).toBeVisible()
      await expect(page.getByText('0', { exact: true })).toBeVisible()
      if (scene === 'lateReveal') {
        await expect(page.getByText('+0', { exact: true })).toBeVisible()
      }
    }
  })
}

test('full and finished rooms refuse fresh seats', async ({ page }) => {
  await page.goto(fixtureUrl + 'roomFull')
  await expect(page.getByText('This room is full.', { exact: true })).toBeVisible()
  await expect(joinButton(page)).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Use another code' })).toHaveAttribute('href', '/')
  await page.goto(fixtureUrl + 'gameEnded')
  await expect(page.getByText('This game has ended.', { exact: true })).toBeVisible()
  await expect(nicknameField(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.playerFixture.connectionCount())).toBe(0)
})

test('a failed send or rejected answer can be retried without waiting for a new question', async ({
  page,
}, info) => {
  await page.goto(fixtureUrl + 'question')
  const mercury = option(page, 'Mercury')
  await expect(mercury).toBeEnabled()
  await page.evaluate(() => window.playerFixture.refuseNextSend())
  const touch = info.project.name === 'phone'
  await press(mercury, touch)
  await expect(page.getByText('Could not send your answer. Tap to try again.')).toBeVisible()
  expect(await sent(page)).toEqual([])
  await press(mercury, touch)
  await expect(mercury).toBeDisabled()
  await page.evaluate(() => window.playerFixture.fail('internal', 'Could not accept this answer'))
  await expect(mercury).toBeEnabled()
  await view(page, 'question')
  await press(mercury, touch)
  expect(await sent(page)).toHaveLength(2)
  await view(page, 'confirmed')
  await expect(page.getByText('Answer locked in', { exact: true })).toBeVisible()
})

test('a player can leave a finished game even if its connection drops', async ({ page }, info) => {
  await page.goto(fixtureUrl + 'final')
  const leave = page.getByRole('link', { name: 'Join another game' })
  await expect(leave).toBeVisible()
  await page.evaluate(() => window.playerFixture.drop())
  await expect(page.getByText('Reconnecting…', { exact: true })).toBeVisible()
  await press(leave, info.project.name === 'phone')
  await expect(heading(page, 'Join a game')).toBeVisible()
})

test('an expired room replaces the last view without retrying the connection', async ({ page }) => {
  await page.goto(fixtureUrl + 'question')
  await expect(option(page, 'Mercury')).toBeEnabled()
  await page.evaluate(() =>
    window.playerFixture.terminate('game_not_found', 'This room has expired'),
  )
  await expect(page.getByText('No game with that code.')).toBeVisible()
  await expect(option(page, 'Mercury')).toHaveCount(0)
  await expect(page.getByText('Reconnecting…', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Use another code' })).toHaveAttribute('href', '/')
})

test('short landscape keeps the question beside two rows of answers through expiry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.clock.install()
  await page.goto(fixtureUrl + 'question')
  const prompt = heading(page, playerViews.question.question.text)
  await expect(prompt).toBeVisible()
  const top = await checkHitTarget(page, option(page, 'Venus'))
  const last = option(page, 'Mars')
  const bottom = await checkHitTarget(page, last)
  const question = (await prompt.boundingBox())!
  expect(question.x + question.width).toBeLessThanOrEqual(top.x)
  expect(bottom.y).toBeGreaterThan(top.y)
  expect(bottom.y + bottom.height).toBeLessThanOrEqual(390)
  await page.clock.fastForward(31_000)
  await expect(page.getByText('Time’s up', { exact: true })).toBeVisible()
  await expect(last).toBeDisabled()
  const after = (await last.boundingBox())!
  // Ignore Chromium's fractional CSS-pixel rounding, not a visible shift.
  for (const edge of ['x', 'y', 'height', 'width'] as const) {
    expect(Math.abs(after[edge] - bottom[edge])).toBeLessThan(1)
  }
})
