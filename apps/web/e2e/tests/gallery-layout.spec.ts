import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'

async function openGallery(page: Page) {
  await page.goto('/gallery')
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true')
}

async function checkLayout(page: Page, width: number) {
  expect(
    await page.evaluate(() => ({
      layout: window.innerWidth,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    })),
  ).toEqual({ layout: width, overflow: 0 })

  // Measure rendered lines, not just the box that might be hiding their ends.
  const clipped = await page
    .locator('#screens, #answers, #players, #leaderboard')
    .evaluateAll((sections) => {
      const problems = new Set<string>()
      for (const section of sections) {
        const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const owner = node.parentElement
          const text = node.textContent?.trim()
          if (!owner || !text || owner.closest('.sr-only, svg, [hidden]')) {
            continue
          }
          const range = document.createRange()
          range.selectNodeContents(node)
          const lines = [...range.getClientRects()]
          for (let box: Element | null = owner; box; box = box.parentElement) {
            const style = getComputedStyle(box)
            const bounds = box.getBoundingClientRect()
            const containX = box.matches('section, th, td, li') || style.overflowX !== 'visible'
            const containY = style.overflowY !== 'visible'
            if (
              lines.some(
                (line) =>
                  (containX && (line.left < bounds.left - 1 || line.right > bounds.right + 1)) ||
                  (containY && (line.top < bounds.top - 1 || line.bottom > bounds.bottom + 1)),
              )
            ) {
              problems.add(`${section.id}: ${text} (${box.tagName})`)
              break
            }
          }
        }
      }
      return [...problems]
    })
  expect(clipped).toEqual([])
}

const controls = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button]'

test.describe('Touch gallery', () => {
  test.skip(({ isMobile }) => !isMobile)
  test('phone gallery wraps its screen samples and keeps the controls tappable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    await openGallery(page)
    await checkLayout(page, 320)
    const small = await page
      .locator('main')
      .locator(controls)
      .filter({ visible: true })
      .evaluateAll((elements) =>
        elements.flatMap((element) => {
          const targets = [element]
          if (element.matches('input[type=checkbox]')) {
            targets.push(...(element.closest('input')?.labels ?? []))
          }
          if (
            targets.some((target) => {
              const { width, height } = target.getBoundingClientRect()
              return width >= 48 && height >= 48
            })
          ) {
            return []
          }
          return [element.outerHTML.split(' class=')[0] + ': ' + element.textContent?.trim()]
        }),
      )
    expect(small).toEqual([])

    // A landscape touch viewport also crosses the editor's desktop breakpoint.
    await page.setViewportSize({ width: 1024, height: 600 })
    const edit = page
      .locator('#buttons')
      .getByRole('button', { name: 'Edit nickname', exact: true })
    const box = await edit.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(48)
    expect(box?.width).toBeGreaterThanOrEqual(48)
  })
})

test.describe('Desktop gallery', () => {
  test.skip(({ isMobile }) => isMobile)
  test('desktop gallery reflows at normal size and the layout of a doubled browser zoom', async ({
    page,
  }) => {
    await openGallery(page)
    await checkLayout(page, 1280)

    // Desktop zoom halves both layout dimensions and doubles the CSS pixel's device size.
    // Chromium's pinch/pageScaleFactor alone only magnifies the visual viewport.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      mobile: false,
      width: 640,
      height: 400,
      deviceScaleFactor: 2,
    })
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2)
    await checkLayout(page, 640)
  })

  test('Tab follows the gallery controls in reading order with an uncovered focus ring', async ({
    page,
  }) => {
    await openGallery(page)
    const stops = page
      .locator('main')
      .locator(controls)
      .filter({ visible: true })
      .and(page.locator(':not(:disabled, [tabindex="-1"])'))
    await expect(stops.first()).toHaveText(/system/i)
    for (const stop of await stops.all()) {
      await page.keyboard.press('Tab')
      await expect(stop).toBeFocused()
      const issue = await stop.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        const points: Array<[number, number]> = [
          [width / 2, height / 2],
          [width / 2, 2],
          [width / 2, height - 2],
          [2, height / 2],
          [width - 2, height / 2],
        ]
        const exposed = points.every(([x, y]) =>
          element.contains(document.elementFromPoint(left + x, top + y)),
        )
        return exposed &&
          element.matches(':focus-visible') &&
          style.outlineStyle !== 'none' &&
          Number.parseFloat(style.outlineWidth) > 0 &&
          style.outlineColor !== 'rgba(0, 0, 0, 0)'
          ? null
          : element.outerHTML.slice(0, 160)
      })
      expect(issue).toBeNull()
    }
  })

  test('System follows the canvas preference and reduced motion stops the pending spinner', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
    await openGallery(page)
    const theme = page.getByRole('group', { name: 'Theme' })
    const canvas = page.locator('body')
    const light = await canvas.evaluate((el) => getComputedStyle(el).backgroundColor)
    await theme.getByRole('button', { name: 'Dark' }).click()
    await expect(canvas).not.toHaveCSS('background-color', light)
    const dark = await canvas.evaluate((el) => getComputedStyle(el).backgroundColor)
    await theme.getByRole('button', { name: 'System' }).click()
    await expect(canvas).toHaveCSS('background-color', light)

    const spinner = page.locator('#buttons button[aria-busy=true] svg').first()
    await expect(spinner).not.toHaveCSS('animation-name', 'none')
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await expect(canvas).toHaveCSS('background-color', dark)
    await expect(spinner).toHaveCSS('animation-name', 'none')
  })
})
