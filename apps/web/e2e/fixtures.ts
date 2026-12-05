import type { Browser } from '@playwright/test'
import { test as base } from '@playwright/test'

const CDP_ENDPOINT = process.env.PLAYWRIGHT_CDP_URL

/**
 * Where the local dev web and API Workers answer. Specs that create quizzes,
 * games or seats run only here: a deployed web Preview's `API` binding reaches
 * the production API, where those writes would outlive the run.
 */
const LOCAL_WEB_ORIGINS = new Set([
  'http://127.0.0.1:3000',
  'http://localhost:3000',
  'http://[::1]:3000',
])

/** The default dev origin, for cookie scoping when no base URL is configured. */
export const LOCAL_WEB_ORIGIN = 'http://127.0.0.1:3000'

/** True when a spec must not run because it is not pointed at the local Workers. */
export function needsLocalWorkers(baseURL: string | undefined): boolean {
  return baseURL === undefined || !LOCAL_WEB_ORIGINS.has(new URL(baseURL).origin)
}

/** Accepts a ws:// endpoint or an http(s) DevTools endpoint and resolves it. */
async function resolveEndpoint(endpoint: string): Promise<string> {
  if (endpoint.startsWith('ws://') || endpoint.startsWith('wss://')) {
    return endpoint
  }

  const versionUrl = new URL('/json/version', endpoint)
  const response = await fetch(versionUrl)

  if (!response.ok) {
    throw new Error(`Could not read ${versionUrl.href}: HTTP ${response.status}`)
  }

  const version: unknown = await response.json()

  if (
    typeof version === 'object' &&
    version !== null &&
    'webSocketDebuggerUrl' in version &&
    typeof version.webSocketDebuggerUrl === 'string'
  ) {
    return version.webSocketDebuggerUrl
  }

  throw new Error(`${versionUrl.href} did not return a webSocketDebuggerUrl`)
}

/**
 * Browser fixture: connect to a remote Chrome DevTools endpoint when
 * `PLAYWRIGHT_CDP_URL` is set, otherwise launch a local Chromium.
 */
export const test = base.extend({
  browser: [
    async ({ playwright }, use) => {
      const browser: Browser =
        CDP_ENDPOINT === undefined
          ? await playwright.chromium.launch({ headless: true })
          : await playwright.chromium.connectOverCDP(await resolveEndpoint(CDP_ENDPOINT))

      await use(browser)
      await browser.close()
    },
    { scope: 'worker' as const },
  ],
})

export { expect } from '@playwright/test'
