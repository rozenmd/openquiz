import type { Locator } from '@playwright/test'
import { expect, test } from '../fixtures'

/** Measure the solid parts of text, edges and rings, before antialiasing. */
async function measure(target: Locator, pseudo: '::placeholder' | null = null) {
  const sample = await target.evaluate((element, pseudo) => {
    const style = getComputedStyle(element)
    const text = getComputedStyle(element, pseudo)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true })

    // Start at the innermost layer. Paint the ancestors behind it, applying
    // group opacity after each background (including semi-transparent fills).
    function luminance(color: string, paintOwnBackground: boolean, opacity = 1) {
      if (!ctx) {
        throw new Error('Missing canvas context')
      }
      ctx.clearRect(0, 0, 1, 1)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = opacity
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      ctx.globalAlpha = 1
      for (let node: Element | null = element; node; node = node.parentElement) {
        const layer = getComputedStyle(node)
        if (paintOwnBackground || node !== element) {
          ctx.globalCompositeOperation = 'destination-over'
          ctx.fillStyle = layer.backgroundColor
          ctx.fillRect(0, 0, 1, 1)
        }
        if (layer.opacity !== '1') {
          ctx.globalCompositeOperation = 'destination-in'
          ctx.fillStyle = `rgb(0 0 0 / ${layer.opacity})`
          ctx.fillRect(0, 0, 1, 1)
        }
      }
      const pixel = ctx.getImageData(0, 0, 1, 1).data
      if (pixel[3] !== 255) {
        throw new Error('Expected opaque page background')
      }
      const linear = (index: number) => {
        const c = pixel[index]! / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return linear(0) * 0.2126 + linear(1) * 0.7152 + linear(2) * 0.0722
    }

    const inside = luminance('transparent', true)
    const outside = luminance('transparent', false)
    const border =
      Number.parseFloat(style.borderTopWidth) > 0
        ? luminance(style.borderTopColor, style.backgroundClip === 'border-box')
        : inside
    return {
      inside,
      outside,
      border,
      ink: luminance(text.color, true, pseudo ? Number(text.opacity) : 1),
      ringInside: luminance(style.outlineColor, true),
      ringOutside: luminance(style.outlineColor, false),
    }
  }, pseudo)
  return {
    ink: ratio(sample.ink, sample.inside),
    edge: ratio(sample.border, sample.outside),
    ringInside: ratio(sample.ringInside, sample.inside),
    ringOutside: ratio(sample.ringOutside, sample.outside),
  }
}

function ratio(a: number, b: number) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

async function checkFocus(control: Locator, offset: number) {
  await control.focus()
  await expect(control).toBeFocused()
  await expect(control).toHaveCSS('outline-style', 'solid')
  await expect(control).toHaveCSS('outline-width', '2px')
  await expect(control).toHaveCSS('outline-offset', `${offset}px`)
  const { ringInside, ringOutside } = await measure(control)
  expect(ringInside, `${control} focus against fill`).toBeGreaterThanOrEqual(3)
  expect(ringOutside, `${control} focus against surround`).toBeGreaterThanOrEqual(3)
}

for (const theme of ['light', 'dark'] as const) {
  test(`gallery ink, edges and keyboard focus in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' })
    await page.goto('/gallery')
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true')
    await page.getByRole('button', { name: new RegExp(`^${theme}$`, 'i') }).click()
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme)
    await page.keyboard.press('Tab')

    const answers = page.locator('#answers')
    const fills = new Set<string>()
    for (const label of ['Option A', 'Option B', 'Option C', 'Option D']) {
      const tile = answers.getByRole('button', { name: new RegExp(label) }).first()
      fills.add(await tile.evaluate((el) => getComputedStyle(el).backgroundColor))
      const text = tile.getByText(label, { exact: true })
      expect((await measure(text)).ink, `${label} ink`).toBeGreaterThanOrEqual(4.5)
      expect((await measure(tile)).edge, `${label} edge`).toBeGreaterThanOrEqual(3)
      await checkFocus(tile, 2)
    }
    expect(fills.size).toBe(4)

    const fields = page.locator('#inputs')
    for (const field of [
      fields.getByRole('textbox', { name: 'Nickname' }).first(),
      fields.getByRole('textbox', { name: 'Room code' }),
      fields.locator('select[name=duration]'),
    ]) {
      const { ink, edge } = await measure(field)
      expect(ink, `${field} text`).toBeGreaterThanOrEqual(4.5)
      expect(edge, `${field} border`).toBeGreaterThanOrEqual(3)
      await checkFocus(field, -2)
    }
    const placeholder = fields.locator('input[placeholder]').first()
    expect((await measure(placeholder, '::placeholder')).ink).toBeGreaterThanOrEqual(4.5)
    for (const name of ['Save nickname', 'Edit nickname', 'Discard changes']) {
      const button = page.locator('#buttons').getByRole('button', { name, exact: true }).first()
      const { ink, edge } = await measure(button)
      expect(ink, `${name} ink`).toBeGreaterThanOrEqual(4.5)
      expect(edge, `${name} edge`).toBeGreaterThanOrEqual(3)
      await checkFocus(button, 2)
    }
  })
}
