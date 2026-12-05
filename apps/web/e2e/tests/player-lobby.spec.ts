import {
  apiPaths,
  GameResponseSchema,
  generateHostKey,
  generatePlayerToken,
  encodeClientMessage,
  parseServerMessage,
  QuizResponseSchema,
} from '@openquiz/shared'
import type { ClientMessage } from '@openquiz/shared'
import type { Locator, Page } from '@playwright/test'
import { Schema } from 'effect'
import { expect, test } from '../fixtures'

const api = 'http://localhost:8787'
const localWebOrigins = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://[::1]:3000',
])

async function createGame() {
  const hostKey = generateHostKey()
  const headers = {
    Authorization: `Bearer ${hostKey}`,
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
          timeLimitSeconds: 120,
        },
      ],
    }),
  )
  const { game } = Schema.decodeUnknownSync(GameResponseSchema)(
    await post(apiPaths.games, { quizId: quiz.id }),
  )
  return { game, hostKey }
}

const score = (tab: Page) =>
  tab
    .locator('dl div')
    .filter({ has: tab.getByText('Your score', { exact: true }) })
    .locator('dd')

const standingScore = (tab: Page) =>
  tab
    .getByRole('row')
    .filter({ has: tab.getByText('You', { exact: true }) })
    .getByRole('cell')
    .last()

// Node's native WebSocket accepts Undici's headers option (unlike the DOM constructor).
declare const WebSocket: typeof globalThis.WebSocket & {
  new (url: string, init: { headers: Record<string, string> }): WebSocket
}

async function open(socket: WebSocket) {
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true })
    socket.addEventListener('error', () => reject(new Error('Local room upgrade failed')), {
      once: true,
    })
  })
}

async function requestView(socket: WebSocket, command: ClientMessage) {
  const data = await new Promise<unknown>((resolve) => {
    socket.addEventListener('message', (event) => resolve(event.data), { once: true })
    socket.send(encodeClientMessage(command))
  })
  const parsed = typeof data === 'string' ? parseServerMessage(data) : null
  if (!parsed?.ok || parsed.value.type !== 'view') {
    throw new Error(`Expected room view after ${command.type}`)
  }
  return parsed.value.view
}

// Realtime frames contain the player token. Keep them out of saved traces.
test.use({ trace: 'off' })
test.skip(
  ({ baseURL }) => !baseURL || !localWebOrigins.has(new URL(baseURL).origin),
  'Requires the local dev web and API workers',
)

test('players join, reload and play a live game, including late arrivals', async ({
  page,
}, info) => {
  test.slow()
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
  const { game, hostKey } = await createGame()
  const press = (button: Locator) => (info.project.use.hasTouch ? button.tap() : button.click())
  async function join(tab: Page, nickname: string) {
    await tab.goto(`/?code=${game.joinCode}`)
    await expect(tab.getByRole('textbox', { name: /code/i })).toHaveValue(game.joinCode)
    await press(tab.getByRole('button', { name: 'Continue' }))
    await tab.getByRole('textbox', { name: 'Nickname' }).fill(nickname)
    await press(tab.getByRole('button', { name: 'Join game' }))
  }
  await join(page, 'Cleo')
  const lobby = page.getByRole('heading', { level: 1, name: 'You’re in, Cleo', exact: true })
  await expect(lobby).toBeVisible()
  await page.reload()
  await expect(lobby).toBeVisible()

  // A room enforces unique nicknames; restoring Cleo must not allocate a second seat.
  const status = await fetch(api + apiPaths.game(game.joinCode), { redirect: 'error' })
  expect(status.status).toBe(200)
  expect(Schema.decodeUnknownSync(GameResponseSchema)(await status.json()).game.playerCount).toBe(1)

  const path = apiPaths.roomSocket(game.joinCode)
  const host = new WebSocket(`ws://localhost:8787${path}?role=host`, {
    headers: { Authorization: `Bearer ${hostKey}` },
  })
  let late: WebSocket | undefined
  try {
    await open(host)
    expect((await requestView(host, { type: 'host.join' })).phase).toBe('lobby')
    const round = await requestView(host, { type: 'host.start' })
    if (round.phase !== 'question') {
      throw new Error('Host did not start a question')
    }
    const answer = page.getByRole('button', { name: /Mercury/ })
    await expect(answer).toBeEnabled()

    // Observe the exact wire deadline (rather than comparing two rounded UI timers).
    late = new WebSocket(`ws://localhost:3000${path}?role=player`)
    await open(late)
    const joined = await requestView(late, {
      type: 'player.join',
      nickname: 'Lin',
      playerToken: generatePlayerToken(),
    })
    if (joined.role !== 'player' || joined.phase !== 'question') {
      throw new Error('Late seat did not receive the live question')
    }
    expect(joined.endsAt).toBe(round.endsAt)
    expect(joined.score).toBe(0)
    expect(joined.answered).toBe(false)
    const midRound = await page.context().newPage()
    await join(midRound, 'Ada')
    await expect(midRound.getByRole('timer')).toBeVisible()
    await expect(midRound.getByRole('button', { name: /Mercury/ })).toBeEnabled()
    await press(answer)
    await expect(page.getByText('Answer locked in', { exact: true })).toBeVisible()
    function advance(phase: 'question' | 'reveal' | 'leaderboard') {
      host.send(
        encodeClientMessage({ type: 'host.advance', expected: { phase, questionIndex: 0 } }),
      )
    }
    advance('question')
    await expect(page.getByRole('heading', { name: 'Correct!', exact: true })).toBeVisible()

    // A new top-level tab has no sessionStorage seat, even in the same context.
    const newcomer = await page.context().newPage()
    await join(newcomer, 'Rue')
    for (const missed of [midRound, newcomer]) {
      await expect(missed.getByRole('heading', { name: 'No answer', exact: true })).toBeVisible()
      await expect(missed.getByText('+0', { exact: true })).toBeVisible()
      await expect(score(missed)).toHaveText('0')
    }
    for (const [phase, title] of [
      ['reveal', 'Leaderboard'],
      ['leaderboard', 'Final results'],
    ] as const) {
      advance(phase)
      for (const tab of [page, newcomer]) {
        await expect(tab.getByRole('heading', { name: title, exact: true })).toBeVisible()
      }
      await expect(standingScore(page)).toHaveText(/^[1-9][\d,]*$/)
      await expect(standingScore(newcomer)).toHaveText('0')
    }
  } finally {
    late?.close()
    host.close()
  }
})
