import type { Browser, Page } from '@playwright/test'
import { expect, test } from '../fixtures'

/**
 * One whole game through the product only: no API seeding, no fixtures and no
 * fake room. The host authors a quiz, starts a game from the library and drives
 * every phase; two phones join (one by code, one through the lobby invite link);
 * a third phone joins in the middle of question 1 and finishes with no answers.
 */

const api = 'http://127.0.0.1:8787'
const devOrigins = new Set(['http://127.0.0.1:3000', 'http://localhost:3000', 'http://[::1]:3000'])

// Room frames carry each player's rejoin token. Keep them out of saved traces.
test.use({ trace: 'off' })
// The spec creates a quiz and a live room through the UI, so only ever run it
// against the local dev Workers. A deployed web Preview reaches the production
// API, where the quizzes would outlive the run.
test.skip(
  ({ baseURL }) => !baseURL || !devOrigins.has(new URL(baseURL).origin),
  'Requires the local dev web and API workers',
)

const quizTitle = 'Space race'

type Question = {
  readonly text: string
  readonly right: string
  readonly wrong: string
  readonly seconds: number
}

const questions: ReadonlyArray<Question> = [
  { text: 'Which planet is closest to the Sun?', right: 'Mercury', wrong: 'Mars', seconds: 60 },
  {
    text: 'Which planet has the most prominent rings?',
    right: 'Saturn',
    wrong: 'Neptune',
    seconds: 30,
  },
  { text: 'Which planet is known as the red planet?', right: 'Mars', wrong: 'Venus', seconds: 30 },
]

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }

const formatScore = (score: number) => String(score).replaceAll(/\B(?=(\d{3})+(?!\d))/g, ',')

async function newPhone(browser: Browser) {
  const context = await browser.newContext(phone)
  return { context, page: await context.newPage() }
}

async function typeAnswer(tab: Page, choice: string) {
  await tab.getByRole('button', { name: choice, exact: true }).click()
  await expect(tab.getByText('Answer locked in', { exact: true })).toBeVisible()
}

/** Join from `/` by typing the code, or from the lobby invite link that prefills it. */
async function join(tab: Page, nickname: string, code: string, inviteHref?: string) {
  await tab.goto(inviteHref ?? '/')
  const codeField = tab.getByRole('textbox', { name: 'Join code' })
  if (inviteHref === undefined) {
    await codeField.fill(code)
  } else {
    await expect(codeField).toHaveValue(code)
  }
  await tab.getByRole('button', { name: 'Continue' }).click()
  await tab.getByRole('textbox', { name: 'Nickname' }).fill(nickname)
  await tab.getByRole('button', { name: 'Join game' }).click()
}

function row(tab: Page, name: string) {
  return tab.getByRole('row').filter({ hasText: name })
}

/** The phone leaderboard marks the current player's own row with "You". */
function ownRow(tab: Page) {
  return row(tab, 'You')
}

async function readStat(tab: Page, label: 'Your rank' | 'Your score') {
  return tab
    .locator('dl div')
    .filter({ has: tab.getByText(label, { exact: true }) })
    .locator('dd')
    .innerText()
}

async function readScore(tab: Page) {
  return Number((await readStat(tab, 'Your score')).replaceAll(',', ''))
}

/** The points the reveal on screen just awarded, read from "+980 points". */
async function readAward(tab: Page) {
  const label = await tab.getByRole('status').filter({ hasText: /^\+\d/ }).innerText()
  const points = /^\+(\d[\d,]*)/.exec(label.trim())?.[1]
  if (points === undefined) {
    throw new Error(`No points award on screen: ${label}`)
  }
  return Number(points.replaceAll(',', ''))
}

async function authorQuiz(host: Page) {
  await host.goto('/quizzes')
  await host.getByRole('button', { name: 'New quiz' }).click()
  await expect(host).toHaveURL(/\/quizzes\/[^/]+$/)
  await host.getByLabel('Quiz title').fill(quizTitle)
  for (const [index, question] of questions.entries()) {
    if (index > 0) {
      await host.getByRole('button', { name: 'Add question' }).click()
    }
    await host.getByLabel('Question text').fill(question.text)
    await host.getByRole('textbox', { name: 'Choice A', exact: true }).fill(question.right)
    await host.getByRole('textbox', { name: 'Choice B', exact: true }).fill(question.wrong)
    await host.getByLabel('Time limit (seconds)').fill(String(question.seconds))
    await host.getByRole('radio', { name: 'Choice A is correct' }).check()
  }
  await host.getByRole('button', { name: 'Save changes' }).click()
  await expect(host.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible()
  await host.getByRole('link', { name: 'Your quizzes' }).click()
  await expect(host.getByRole('heading', { level: 1, name: 'Your quizzes' })).toBeVisible()
}

test('a host and three phones play a quiz from the editor to the final standings', async ({
  page: host,
  browser,
}) => {
  test.setTimeout(180_000)
  // Vite answers the harness's readiness check before the API Worker starts.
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
  const comet = await newPhone(browser)
  const meteor = await newPhone(browser)
  const nova = await newPhone(browser)
  const phones = [comet, meteor, nova]
  try {
    await authorQuiz(host)
    await expect(host.getByRole('link', { name: quizTitle })).toBeVisible()
    await expect(host.getByText(`${questions.length} questions`, { exact: true })).toBeVisible()

    // A game starts from the library row, not from the editor.
    await host.getByRole('button', { name: 'Start game' }).click()
    await expect(host).toHaveURL(/\/host\/\d{6}$/)
    const code = new URL(host.url()).pathname.split('/').at(-1) ?? ''
    expect(code).toMatch(/^\d{6}$/)

    await expect(host.getByRole('heading', { level: 1, name: quizTitle })).toBeVisible()
    // The code is read aloud digit by digit, and the invite link carries it.
    await expect(host.getByText(code.split('').join(' '), { exact: true })).toBeVisible()
    const invite = host.getByRole('link', { name: 'Scan or open the join link' })
    const inviteHref = await invite.getAttribute('href')
    expect(inviteHref).toBeTruthy()
    expect(new URL(inviteHref ?? '').searchParams.get('code')).toBe(code)

    await join(comet.page, 'Comet', code)
    await expect(
      comet.page.getByRole('heading', { level: 1, name: 'You’re in, Comet' }),
    ).toBeVisible()
    await join(meteor.page, 'Meteor', code, inviteHref ?? undefined)
    await expect(
      meteor.page.getByRole('heading', { level: 1, name: 'You’re in, Meteor' }),
    ).toBeVisible()
    await expect(host.getByText('Comet', { exact: true })).toBeVisible()
    await expect(host.getByText('Meteor', { exact: true })).toBeVisible()

    await host.getByRole('button', { name: 'Start', exact: true }).click()
    const first = questions[0]
    if (first === undefined) {
      throw new Error('The quiz has no questions')
    }
    await expect(host.getByRole('heading', { level: 1, name: first.text })).toBeVisible()
    await expect(host.getByText('0 of 2 answered', { exact: true })).toBeVisible()
    for (const { page } of [comet, meteor]) {
      await expect(page.getByRole('heading', { level: 1, name: first.text })).toBeVisible()
    }

    // Comet answers first; Nova joins while question 1 is still open, so the
    // round must not auto-advance before the host reveals it.
    await typeAnswer(comet.page, first.right)
    await join(nova.page, 'Nova', code, inviteHref ?? undefined)
    await expect(nova.page.getByRole('heading', { level: 1, name: first.text })).toBeVisible()
    await expect(nova.page.getByRole('button', { name: first.wrong, exact: true })).toBeEnabled()
    await expect(host.getByText('1 of 3 answered', { exact: true })).toBeVisible()
    await typeAnswer(meteor.page, first.wrong)
    await expect(host.getByText('2 of 3 answered', { exact: true })).toBeVisible()

    await host.getByRole('button', { name: 'Reveal answer' }).click()
    await expect(
      host.getByRole('paragraph').filter({ hasText: 'Answer reveal · Question 1 of 3' }),
    ).toHaveText('Answer reveal · Question 1 of 3')
    const correctTile = host.getByRole('listitem').filter({ hasText: 'Correct answer' })
    await expect(correctTile).toContainText(first.right)
    await expect(correctTile).toContainText('1 answer')
    await expect(host.getByRole('listitem').filter({ hasText: first.wrong })).toContainText(
      '1 answer',
    )

    await expect(comet.page.getByRole('heading', { level: 1, name: 'Correct!' })).toBeVisible()
    const cometScore = await readScore(comet.page)
    const cometAwards = [await readAward(comet.page)]
    expect(cometAwards[0]).toBeGreaterThan(0)
    expect(cometAwards[0]).toBe(cometScore)
    expect(await readStat(comet.page, 'Your rank')).toBe('#1')
    await expect(meteor.page.getByRole('heading', { level: 1, name: 'Not quite' })).toBeVisible()
    await expect(meteor.page.getByRole('status').filter({ hasText: '+0 points' })).toBeVisible()
    expect(await readScore(meteor.page)).toBe(0)
    expect(await readStat(meteor.page, 'Your rank')).toBe('#2')
    // Nova missed the whole question: a neutral "No answer" and no points.
    await expect(nova.page.getByRole('heading', { level: 1, name: 'No answer' })).toBeVisible()
    await expect(nova.page.getByRole('status').filter({ hasText: '+0 points' })).toHaveClass(
      /text-ink-muted/,
    )
    expect(await readScore(nova.page)).toBe(0)
    expect(await readStat(nova.page, 'Your rank')).toBe('#2')

    await host.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(host.getByRole('heading', { level: 1, name: 'Leaderboard' })).toBeVisible()
    await expect(row(host, 'Comet').getByRole('cell').first()).toHaveText('1')
    await expect(row(host, 'Comet').getByRole('cell').last()).toHaveText(formatScore(cometScore))
    await expect(row(host, 'Meteor').getByRole('cell').first()).toHaveText('2')
    await expect(row(host, 'Meteor').getByRole('cell').last()).toHaveText('0')
    for (const { page } of phones) {
      await expect(page.getByRole('heading', { level: 1, name: 'Leaderboard' })).toBeVisible()
    }
    await expect(ownRow(meteor.page).getByRole('cell').last()).toHaveText('0')

    // Questions 2 and 3: Comet is right, Meteor is wrong and Nova stays silent.
    for (const [index, question] of questions.slice(1).entries()) {
      await host.getByRole('button', { name: 'Next question' }).click()
      await expect(host.getByRole('heading', { level: 1, name: question.text })).toBeVisible()
      await typeAnswer(comet.page, question.right)
      await typeAnswer(meteor.page, question.wrong)
      await host.getByRole('button', { name: 'Reveal answer' }).click()
      const number = `${index + 2} of ${questions.length}`
      await expect(
        host.getByRole('paragraph').filter({ hasText: `Answer reveal · Question ${number}` }),
      ).toHaveText(`Answer reveal · Question ${number}`)
      await expect(comet.page.getByRole('heading', { level: 1, name: 'Correct!' })).toBeVisible()
      cometAwards.push(await readAward(comet.page))
      await expect(nova.page.getByRole('heading', { level: 1, name: 'No answer' })).toBeVisible()
      await host.getByRole('button', { name: 'Next', exact: true }).click()
      await expect(host.getByRole('heading', { level: 1, name: 'Leaderboard' })).toBeVisible()
    }
    await host.getByRole('button', { name: 'Show final results' }).click()

    // Final standings: Comet first, Meteor and Nova tied on zero.
    await expect(host.getByRole('heading', { level: 1, name: 'Final results' })).toBeVisible()
    for (const { page } of phones) {
      await expect(page.getByRole('heading', { level: 1, name: 'Final results' })).toBeVisible()
    }
    await expect(ownRow(comet.page).getByRole('cell').first()).toHaveText('1')
    const finalScore = Number(
      (await ownRow(comet.page).getByRole('cell').last().innerText()).replaceAll(',', ''),
    )
    // Every round's award is positive and the final score is their sum, so the
    // cumulative score cannot silently drop a round.
    expect(cometAwards).toHaveLength(questions.length)
    for (const award of cometAwards) {
      expect(award).toBeGreaterThan(0)
    }
    expect(finalScore).toBe(cometAwards.reduce((total, award) => total + award, 0))
    for (const tab of [meteor.page, nova.page]) {
      await expect(ownRow(tab).getByRole('cell').first()).toHaveText('2')
      await expect(ownRow(tab).getByRole('cell').last()).toHaveText('0')
    }
    await expect(row(host, 'Comet').getByRole('cell').first()).toHaveText('1')
    await expect(row(host, 'Comet').getByRole('cell').last()).toHaveText(formatScore(finalScore))
    await expect(row(host, 'Meteor').getByRole('cell').first()).toHaveText('2')
    await expect(row(host, 'Nova').getByRole('cell').first()).toHaveText('2')
    await expect(row(host, 'Meteor').getByRole('cell').last()).toHaveText('0')
    await expect(row(host, 'Nova').getByRole('cell').last()).toHaveText('0')

    // Both endpoints lead somewhere: the host returns to the library and a
    // phone can start over on the join screen.
    await host.getByRole('link', { name: 'Back to my quizzes' }).click()
    await expect(host.getByRole('heading', { level: 1, name: 'Your quizzes' })).toBeVisible()
    await expect(host.getByRole('link', { name: quizTitle })).toBeVisible()
    await nova.page.getByRole('link', { name: 'Join another game' }).click()
    await expect(nova.page.getByRole('heading', { level: 1, name: 'Join a game' })).toBeVisible()
  } finally {
    for (const { context } of phones) {
      await context.close()
    }
  }
})
