import { expect, test } from '@playwright/test'
import { openPage, readState, setValue } from './helpers'

test.describe('on a 390 px phone', () => {
  test('keeps the panel above the chips, all on screen, with no sideways scroll', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    const layout = await page.evaluate(() => {
      const panel = document.getElementById('top-panel')?.getBoundingClientRect()
      const chips = document.getElementById('leg-chips')?.getBoundingClientRect()
      return {
        panelBottom: panel?.bottom ?? NaN,
        chipsTop: chips?.top ?? NaN,
        chipsBottom: chips?.bottom ?? NaN,
        height: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        width: window.innerWidth
      }
    })
    expect(layout.panelBottom).toBeLessThan(layout.chipsTop)
    expect(layout.chipsBottom).toBeLessThanOrEqual(layout.height)
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width)
  })

  test('keeps the wind chips clear of the map credit', async ({ page }) => {
    await openPage(page)
    const chips = await page.locator('#leg-chips').boundingBox()
    const credit = await page.locator('.leaflet-control-attribution').boundingBox()
    const chipsBottom = Number(chips?.y) + Number(chips?.height)
    expect(chipsBottom).toBeLessThanOrEqual(Number(credit?.y))
  })

  test('has chips at least 44 px tall to tap', async ({ page }) => {
    await openPage(page)
    for (const chip of await page.locator('.leg-chip').all()) {
      expect((await chip.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    }
  })
})

test.describe('on a 320 px phone', () => {
  test.use({ viewport: { width: 320, height: 568 } })

  test('fits the pattern below the top panel, even with a caution, and caps the panel', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await setValue(page, 'forecast-hour', '1')
    // Letting go of the slider refits the map
    await page.locator('#forecast-hour').dispatchEvent('change')
    expect((await readState(page)).cautions).toHaveLength(1)
    const patternBelowPanel = async (): Promise<boolean> => {
      const below: boolean = await page.evaluate(() => {
        const panel = document.getElementById('top-panel')?.getBoundingClientRect()
        const pattern = document.querySelector('path.leaflet-interactive:not([stroke-dasharray])')?.getBoundingClientRect()
        return (pattern?.top ?? 0) >= (panel?.bottom ?? Infinity) - 2
      })
      return below
    }
    await expect.poll(patternBelowPanel).toBe(true)
    const panel = await page.locator('#top-panel').boundingBox()
    expect(panel?.height).toBeLessThanOrEqual(568 / 2 + 1)
  })
})

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false })

  test('shows zoom buttons', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('.leaflet-control-zoom')).toBeVisible()
  })
})
