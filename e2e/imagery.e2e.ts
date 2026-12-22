import { expect, test, type Page } from '@playwright/test'
import { chooseDropZone, ESRI_TILES, openPage, readState, stubForecast } from './helpers'

test('shows Esri photos with the key and the credit Esri asks for', async ({ page }) => {
  const tileUrls: string[] = []
  page.on('request', request => {
    const url = String(request.url())
    if (url.includes('arcgis')) tileUrls.push(url)
  })
  await openPage(page)
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeAttached()
  expect(tileUrls[0]).toMatch(/World_Imagery\/MapServer\/tile\/\d+\/\d+\/\d+\?token=test-key$/)
  await expect(page.locator('.leaflet-control-attribution')).toContainText('Powered by Esri')
  await expect(page.locator('#imagery-note')).toBeHidden()
})

for (const [failure, answer] of [
  ['the photo service is unreachable', null],
  // Seen from Esri for a bad key: an error, but with a success status
  ['the key is refused with a 200', { status: 200, contentType: 'application/json', body: '{"error":{"code":498,"message":"Token Invalid."}}' }]
] as const) {
  test(`still draws the pattern, dark on a plain background, when ${failure}`, async ({ page }) => {
    await stubForecast(page)
    await page.route(ESRI_TILES, async route => { await (answer === null ? route.abort() : route.fulfill(answer)) })
    await page.goto('/')
    await expect(page.locator('#imagery-note')).toContainText('Aerial photos aren\'t loading')
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    expect((await readState(page)).points).toBe(4)
    await expect(page.locator('path.leaflet-interactive:not([stroke-dasharray])')).toHaveAttribute('stroke', '#222')
  })
}

test('takes the message away when the photos come back', async ({ page }) => {
  await stubForecast(page)
  let down = true
  await page.route(ESRI_TILES, async route => { await (down ? route.abort() : route.fallback()) })
  await page.goto('/')
  await expect(page.locator('#imagery-note')).toBeVisible()
  down = false
  // Choosing another drop zone asks for new tiles
  await chooseDropZone(page, 'Hinton')
  await expect(page.locator('#imagery-note')).toBeHidden()
  await expect(page.locator('path.leaflet-interactive:not([stroke-dasharray])')).toHaveAttribute('stroke', 'yellow')
})

for (const [move, go] of [
  ['to another drop zone', async (page: Page) => { await chooseDropZone(page, 'Hinton') }],
  // Far enough to empty the screen, but near enough that Leaflet keeps the old tiles off screen
  ['a screen away', async (page: Page) => {
    for (let i = 0; i < 2; i++) {
      await page.mouse.move(370, 600)
      await page.mouse.down()
      await page.mouse.move(20, 600, { steps: 8 })
      await page.waitForTimeout(300)
      await page.mouse.up()
    }
  }]
] as const) {
  test(`says so when photos stop loading after moving ${move}`, async ({ page }) => {
    await stubForecast(page)
    let down = false
    await page.route(ESRI_TILES, async route => { await (down ? route.abort() : route.fallback()) })
    await page.goto('/')
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await expect(page.locator('.leaflet-tile-loaded').first()).toBeAttached()
    await expect(page.locator('#imagery-note')).toBeHidden()
    down = true
    await go(page)
    await expect(page.locator('#imagery-note')).toBeVisible()
  })
}
