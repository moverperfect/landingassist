import { expect, test, type Page } from '@playwright/test'
import { answer, openPage, setValue, twoDayForecast } from './helpers'

async function openTwoDays (page: Page): Promise<void> {
  await openPage(page, async route => { await answer(route, twoDayForecast()) })
  await expect(page.locator('#forecast-time')).toHaveText('Wed 10:00')
}

test('asks for 48 hours, and names the days along them', async ({ page }) => {
  const asked: Array<string | null> = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.hostname === 'api.open-meteo.com') asked.push(url.searchParams.get('forecast_hours'))
  })
  await openTwoDays(page)
  expect(asked).toEqual(['48'])
  await expect(page.locator('.wind-top')).toHaveCount(48)
  await expect(page.locator('.hour-days span')).toHaveText(['Today', 'Tomorrow', 'Fri'])
})

for (const width of [390, 320]) {
  test(`a tap on any hour's bar picks that hour, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await openTwoDays(page)
    const chart: { x: number, y: number, width: number } | null = await page.locator('#hour-chart').boundingBox()
    if (chart === null) throw new Error('no chart')
    for (const hour of [0, 1, 10, 23, 24, 36, 46, 47]) {
      await page.touchscreen.tap(chart.x + (hour + 0.5) / 48 * chart.width, chart.y + 25)
      await expect(page.locator('#forecast-hour')).toHaveValue(String(hour))
    }
  })
}

test('steps an hour at a time, and stops at both ends', async ({ page }) => {
  await openTwoDays(page)
  await page.tap('#hour-earlier')
  await expect(page.locator('#forecast-time')).toHaveText('Wed 10:00')
  await page.tap('#hour-later')
  await expect(page.locator('#forecast-time')).toHaveText('Wed 11:00')
  await setValue(page, 'forecast-hour', '46')
  await page.tap('#hour-later')
  await page.tap('#hour-later')
  await expect(page.locator('#forecast-time')).toHaveText('Fri 09:00')
})

test('marks hours as fast as the canopy, and follows the canopy speed', async ({ page }) => {
  await openTwoDays(page)
  await expect(page.locator('.wind-top.too-strong')).toHaveCount(12)
  await expect(page.locator('#hour-wind')).toHaveText('Ground 26 knots, 1000 ft 26 knots. Dashed: canopy, 17.4 knots.')
  await setValue(page, 'canopy-speed', '35')
  await expect(page.locator('.wind-top.too-strong')).toHaveCount(0)
  await setValue(page, 'canopy-speed', '')
  await expect(page.locator('.canopy-line')).toHaveCount(0)
  await expect(page.locator('#forecast-hour')).toHaveAttribute('aria-valuetext', 'Wed 10:00. Ground 26 knots, 1000 ft 26 knots.')
})

test('goes away when there is no forecast', async ({ page }) => {
  await openPage(page, async route => { await route.fulfill({ status: 500, body: 'down' }) })
  await expect(page.locator('#forecast-time')).toHaveText('unavailable')
  await expect(page.locator('#hour-picker')).toBeHidden()
  await expect(page.locator('#hour-wind')).toHaveText('')
})
