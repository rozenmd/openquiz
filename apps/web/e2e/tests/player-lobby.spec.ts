import { apiPaths, GameResponseSchema, generateHostKey, QuizResponseSchema } from '@openquiz/shared'
import type { Locator } from '@playwright/test'
import { Schema } from 'effect'
import { expect, test } from '../fixtures'

const api = 'http://localhost:8787'
const localWebOrigins = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://[::1]:3000',
])

async function createGame() {
  const headers = {
    Authorization: `Bearer ${generateHostKey()}`,
    'Content-Type': 'application/json',
  }
  async function post(path: string, body: unknown) {
    const response = await fetch(api + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
    })
    expect(response.status).toBe(201)
    return response.json<unknown>()
  }
  const { quiz } = Schema.decodeUnknownSync(QuizResponseSchema)(
    await post(apiPaths.quizzes, {
      title: 'Solar system',
      questions: [
        {
          text: 'Which planet is closest to the Sun?',
          choices: ['Mercury', 'Venus'],
          correctChoiceIndex: 0,
        },
      ],
    }),
  )
  return Schema.decodeUnknownSync(GameResponseSchema)(
    await post(apiPaths.games, { quizId: quiz.id }),
  ).game
}

// Realtime frames contain the player token. Keep them out of saved traces.
test.use({ trace: 'off' })
test.skip(
  ({ baseURL }) => !baseURL || !localWebOrigins.has(new URL(baseURL).origin),
  'Requires the local dev web and API workers',
)

test('a player joins a live lobby and reloads into the same seat', async ({ page }, info) => {
  // Vite can answer the harness's readiness check before the API starts.
  await expect
    .poll(
      () =>
        fetch(`${api}/health`).then(
          (response) => response.status,
          () => 0,
        ),
      { timeout: 30_000 },
    )
    .toBe(200)
  const game = await createGame()
  const press = (button: Locator) => (info.project.use.hasTouch ? button.tap() : button.click())
  await page.goto(`/?code=${game.joinCode}`)
  await expect(page.getByRole('textbox', { name: /code/i })).toHaveValue(game.joinCode)
  await press(page.getByRole('button', { name: 'Continue' }))
  await page.getByRole('textbox', { name: 'Nickname' }).fill('Cleo')
  await press(page.getByRole('button', { name: 'Join game' }))
  const lobby = page.getByRole('heading', { level: 1, name: 'You’re in, Cleo', exact: true })
  await expect(lobby).toBeVisible()
  await page.reload()
  await expect(lobby).toBeVisible()

  // A room enforces unique nicknames; restoring Cleo must not allocate a second seat.
  const status = await fetch(api + apiPaths.game(game.joinCode), { redirect: 'error' })
  expect(status.status).toBe(200)
  expect(Schema.decodeUnknownSync(GameResponseSchema)(await status.json()).game.playerCount).toBe(1)
})
