import type { QuizInput } from '@openquiz/shared'
import {
  apiPaths,
  GameResponseSchema,
  generateHostKey,
  generateJoinCode,
  QuizResponseSchema,
} from '@openquiz/shared'
import type { APIRequestContext } from '@playwright/test'
import { Schema } from 'effect'
import { HOST_KEY_COOKIE } from '../../src/lib/host-key'
import { expect, test } from '../fixtures'

const api = 'http://127.0.0.1:8787'
const devOrigins = ['http://127.0.0.1:3000', 'http://localhost:3000', 'http://[::1]:3000']

// Seed only the two local dev Workers. Neither test credentials nor socket
// frames containing a player's rejoin token belong in a saved trace.
test.use({ trace: 'off' })
test.skip(
  ({ baseURL }) => !baseURL || !devOrigins.includes(new URL(baseURL).origin),
  'Requires local dev Workers',
)

async function seed(request: APIRequestContext) {
  await expect
    .poll(
      async () =>
        fetch(`${api}/health`).then(
          (r) => r.status,
          () => 0,
        ),
      { timeout: 30_000 },
    )
    .toBe(200)
  const key = generateHostKey()
  const headers = { Authorization: `Bearer ${key}` }
  const data: QuizInput = {
    title: 'Solar system',
    questions: [
      {
        text: 'Which planet is closest to the Sun?',
        choices: ['Mercury', 'Mars'],
        correctChoiceIndex: 0,
        timeLimitSeconds: 120,
      },
    ],
  }
  const quiz = await request.post(api + apiPaths.quizzes, { headers, data, maxRedirects: 0 })
  expect(quiz.status()).toBe(201)
  const { id: quizId } = Schema.decodeUnknownSync(QuizResponseSchema)(await quiz.json()).quiz
  const game = await request.post(api + apiPaths.games, {
    headers,
    data: { quizId },
    maxRedirects: 0,
  })
  expect(game.status()).toBe(201)
  const { joinCode } = Schema.decodeUnknownSync(GameResponseSchema)(await game.json()).game
  return { key, joinCode }
}

test('real room distinguishes missing and forbidden host connections', async ({
  page,
  request,
}) => {
  const { joinCode } = await seed(request)
  // Check the candidate is unused rather than assuming a particular code is free.
  let missing: string
  do {
    missing = generateJoinCode()
  } while ((await request.get(api + apiPaths.game(missing))).status() === 200)
  await page.goto(`/host/${missing}`)
  await expect(page.getByRole('heading', { name: 'Room not found' })).toBeVisible()
  await page.goto(`/host/${joinCode}`)
  await expect(
    page.getByRole('heading', { name: 'You’re not the host of this game' }),
  ).toBeVisible()
  await expect(page.getByRole('button')).toHaveCount(0)
})

test('the join link admits a player and the host runs a scored game', async ({
  page,
  request,
  context,
  browser,
  baseURL,
}) => {
  const { key, joinCode } = await seed(request)
  await context.addCookies([
    { name: HOST_KEY_COOKIE, value: key, url: baseURL ?? devOrigins[0], httpOnly: true },
  ])
  await page.goto(`/host/${joinCode}`)
  const start = page.getByRole('button', { name: 'Start', exact: true })
  await expect(start).toBeDisabled()
  const link = await page
    .getByRole('link', { name: 'Scan or open the join link' })
    .getAttribute('href')
  if (!link) {
    throw new Error('Missing lobby join link')
  }
  const player = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    await player.goto(link)
    await expect(player.getByRole('textbox', { name: /code/i })).toHaveValue(joinCode)
    await player.getByRole('button', { name: 'Continue' }).click()
    await player.getByRole('textbox', { name: 'Nickname' }).fill('Comet')
    await player.getByRole('button', { name: 'Join game' }).click()
    await expect(player.getByRole('heading', { name: 'You’re in, Comet' })).toBeVisible()
    await expect(page.getByText('Comet', { exact: true })).toBeVisible()
    await start.click()
    await expect(
      page.getByRole('heading', { name: 'Which planet is closest to the Sun?' }),
    ).toBeVisible()
    await expect(page.getByText('0 of 1 answered')).toBeVisible()
    await player.getByRole('button', { name: /Mercury/ }).click()
    const correct = page.getByRole('listitem').filter({ hasText: 'Correct answer' })
    await expect(correct).toContainText('Mercury')
    await expect(correct).toContainText('1 answer')
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Leaderboard', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Show final results' }).click()
    await expect(page.getByRole('heading', { name: 'Final results' })).toBeVisible()
    const result = page.getByRole('row', { name: /Comet/ })
    await expect(result.getByRole('cell').first()).toHaveText('1')
    expect(
      Number((await result.getByRole('cell').last().innerText()).replaceAll(',', '')),
    ).toBeGreaterThan(0)
  } finally {
    await player.close()
  }
})
