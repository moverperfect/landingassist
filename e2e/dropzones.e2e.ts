import { expect, test, type Page } from '@playwright/test'
import { chooseDropZone, openPage, readState } from './helpers'

/** The latitude and longitude of each Open-Meteo request the page makes. */
function forecastRequests (page: Page): Array<{ lat: string, lng: string }> {
  const seen: Array<{ lat: string, lng: string }> = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.hostname === 'api.open-meteo.com') seen.push({ lat: url.searchParams.get('latitude') ?? '', lng: url.searchParams.get('longitude') ?? '' })
  })
  return seen
}

test('the sheet lists drop zones by type, searches, and switches drop zone and forecast', async ({ page }) => {
  const requests = forecastRequests(page)
  await openPage(page)
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  await page.click('#dz-button')
  await expect(page.locator('#dz-dialog')).toBeVisible()
  await expect(page.locator('#dz-list .dz-group').first()).toHaveText('Drop zones')
  await page.fill('#dz-search', 'hin')
  await expect(page.locator('#dz-list .dz-row')).toHaveCount(1)
  await page.locator('#dz-list .dz-row', { hasText: 'Hinton' }).click()
  await expect(page.locator('#dz-dialog')).toBeHidden()
  await expect(page.locator('#dz-button')).toHaveText(/Hinton/)
  await expect.poll(() => requests.at(-1)?.lat).toBe('52.0282')
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  expect((await readState(page)).points).toBe(4)
})

test.describe('using my location near a drop zone', () => {
  // About 1 km north-east of Hinton's landing area
  test.use({ geolocation: { latitude: 52.035, longitude: -1.196 }, permissions: ['geolocation'] })

  test('picks that drop zone and says so', async ({ page }) => {
    await openPage(page)
    await page.click('#locate-button')
    await expect(page.locator('#dz-button')).toHaveText(/Hinton/)
    await expect(page.locator('#location-status')).toHaveText(/You're at Hinton \(1\.\d km away\)/)
  })

  test('then lists drop zones nearest first, with distances', async ({ page }) => {
    await openPage(page)
    await page.click('#locate-button')
    await expect(page.locator('#dz-button')).toHaveText(/Hinton/)
    await page.click('#dz-button')
    const first = page.locator('#dz-list .dz-row').first()
    await expect(first).toContainText('Hinton')
    await expect(first).toContainText(/\d\.\d km/)
  })
})

test.describe('using my location away from every drop zone', () => {
  // The Peak District, far from any listed drop zone
  test.use({ geolocation: { latitude: 53.361234, longitude: -1.812345 }, permissions: ['geolocation'] })

  test('fetches a new forecast when a tap moves "my location" to a different area', async ({ page }) => {
    const requests = forecastRequests(page)
    await openPage(page)
    await page.click('#locate-button')
    await expect.poll(() => requests.at(-1)).toEqual({ lat: '53.3600', lng: '-1.8100' })
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    // Zoom right out so one tap lands far enough away to round to a different position
    await page.evaluate(() => { for (let i = 0; i < 8; i++) document.querySelector<HTMLElement>('.leaflet-container')?.dispatchEvent(new WheelEvent('wheel', { deltaY: 300, bubbles: true })) })
    await page.waitForTimeout(800)
    await page.mouse.click(60, 700)
    await expect.poll(() => requests.length).toBeGreaterThan(2)
    expect(requests.at(-1)).not.toEqual({ lat: '53.3600', lng: '-1.8100' })
  })

  test('plans where you are, and only sends the forecast a rounded position', async ({ page }) => {
    const requests = forecastRequests(page)
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await page.click('#locate-button')
    await expect(page.locator('#dz-button')).toHaveText(/My location/)
    await expect(page.locator('#location-status')).toHaveText(/No drop zone within 5 km/)
    await expect.poll(() => requests.at(-1)).toEqual({ lat: '53.3600', lng: '-1.8100' })
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    expect((await readState(page)).points).toBe(4)
  })
})

test('ignores a slow location answer once a drop zone has been chosen', async ({ page }) => {
  // A location answer (near Langar) held back until the test releases it
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: (ok: PositionCallback) => {
          Object.assign(window, { answerLocation: () => ok({ coords: { latitude: 52.8906, longitude: -0.9056 } } as unknown as GeolocationPosition) })
        }
      }
    })
  })
  await openPage(page)
  await page.click('#locate-button')
  await chooseDropZone(page, 'Hinton')
  await page.evaluate(() => (window as unknown as { answerLocation: () => void }).answerLocation())
  await expect(page.locator('#dz-button')).toHaveText(/Hinton/)
  await expect(page.locator('#location-status')).toBeHidden()
})

test.describe('when location is refused', () => {
  test.use({ permissions: [] })

  test('says how to fix it, and keeps the drop zone', async ({ page }) => {
    await openPage(page)
    await page.context().clearPermissions()
    await page.click('#locate-button')
    await expect(page.locator('#location-status')).toHaveText(/turned off|isn't available|took too long/)
    await expect(page.locator('#dz-button')).toHaveText(/Langar/)
  })
})

test('asks for the landing area at a drop zone whose target is approximate, until it\'s tapped', async ({ page }) => {
  await openPage(page)
  await expect(page.locator('#landing-note')).toBeHidden()
  await chooseDropZone(page, 'Sibson')
  await expect(page.locator('#landing-note')).toHaveText(/approximate: tap the map on your landing area/)
  await page.mouse.click(200, 650)
  await expect(page.locator('#landing-note')).toBeHidden()
})

test('remembers a landing point tapped on the map for that drop zone, until reset', async ({ page }) => {
  await openPage(page)
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  const marker = page.locator('.leaflet-marker-icon')
  const start = await marker.boundingBox()
  await page.mouse.click(200, 650)
  await expect.poll(async () => (await marker.boundingBox())?.y).not.toBe(start?.y)
  const saved = await page.evaluate(() => localStorage.getItem('landing-point:langar'))
  expect(saved).toMatch(/"lat":/)

  await page.reload()
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  expect(await page.evaluate(() => localStorage.getItem('landing-point:langar'))).toBe(saved)

  await page.click('#settings-button')
  await page.click('#reset-landing')
  expect(await page.evaluate(() => localStorage.getItem('landing-point:langar'))).toBeNull()
})

test('choosing a drop zone from the sheet works with blocked storage too', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, { get () { throw new DOMException('blocked', 'SecurityError') } })
    }
  })
  await openPage(page)
  await chooseDropZone(page, 'Hinton')
  await expect(page.locator('#dz-button')).toHaveText(/Hinton/)
  expect(errors).toEqual([])
})
