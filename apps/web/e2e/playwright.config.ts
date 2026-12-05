import path from 'node:path'
import { defineConfig } from '@playwright/test'

const repoRoot = path.resolve(import.meta.dirname, '../../..')
const artifactsDir = path.join(import.meta.dirname, '.artifacts')
const isCI = Boolean(process.env.CI)
const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000'
const remoteCDP = process.env.PLAYWRIGHT_CDP_URL !== undefined

/**
 * End-to-end harness.
 *
 * `PLAYWRIGHT_CDP_URL` connects every worker to a remote Chrome DevTools
 * endpoint (for example http://browser.workspace) instead of launching a
 * local Chromium. `E2E_BASE_URL` points the tests at an already-running
 * server, which also skips the webServer block.
 */
export default defineConfig({
  testDir: path.join(import.meta.dirname, 'tests'),
  outputDir: path.join(artifactsDir, 'test-results'),
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // A remote browser usually serves one session at a time.
  workers: remoteCDP ? 1 : undefined,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: path.join(artifactsDir, 'report') }],
  ],
  use: {
    baseURL,
    colorScheme: 'light',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer:
    process.env.E2E_BASE_URL === undefined
      ? {
          command: 'pnpm dev',
          url: 'http://127.0.0.1:3000',
          cwd: repoRoot,
          reuseExistingServer: !isCI,
          timeout: 120_000,
        }
      : undefined,
})
