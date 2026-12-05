import type { Browser } from '@playwright/test'
import { test as base } from '@playwright/test'

const CDP_ENDPOINT = process.env.PLAYWRIGHT_CDP_URL

/**
 * Browser fixture: connect to a remote Chrome DevTools endpoint when
 * `PLAYWRIGHT_CDP_URL` is set, otherwise launch a local Chromium.
 */
export const test = base.extend({
  browser: [
    async ({ playwright }, use) => {
      const browser: Browser = CDP_ENDPOINT
        ? await playwright.chromium.connectOverCDP(CDP_ENDPOINT)
        : await playwright.chromium.launch({ headless: true })

      await use(browser)
      await browser.close()
    },
    { scope: 'worker' as const },
  ],
})

export { expect } from '@playwright/test'
