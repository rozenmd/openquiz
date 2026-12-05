import path from 'node:path'
import type { Page, TestInfo } from '@playwright/test'

const SCREENSHOT_DIR = path.join(import.meta.dirname, '.artifacts', 'screenshots')

export type CaptureOptions = {
  fullPage?: boolean
}

/**
 * Saves a named screenshot under e2e/.artifacts/screenshots/<project>/ and
 * attaches it to the HTML report. The project name (phone or desktop) keeps
 * the two sizes apart.
 */
export async function capture(
  page: Page,
  testInfo: TestInfo,
  name: string,
  options: CaptureOptions = {},
): Promise<string> {
  const file = path.join(SCREENSHOT_DIR, testInfo.project.name, `${name}.png`)

  await page.screenshot({ path: file, fullPage: options.fullPage ?? false })
  await testInfo.attach(name, { path: file, contentType: 'image/png' })

  return file
}
