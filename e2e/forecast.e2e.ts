import { expect, test } from '@playwright/test'
import { answer, chooseDropZone, chooseUnit, forecast, heldForecast, isOpen, openPage, readState, setValue } from './helpers'

const legs = ['downwind', 'base', 'final'] as const

test.describe('with the forecast', () => {
  test('fills every leg from the forecast and draws the pattern', async ({ page }) => {
    const requests = await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    const state = await readState(page)
    expect(state.points).toBe(4)
    expect(state.chips).toEqual([expect.stringMatching(/^Downwind \d+ knots \d+°$/), expect.stringMatching(/^Base /), expect.stringMatching(/^Final /)])
    expect(state.note).toMatch(/from the forecast/)
    expect(state.warning).toBeNull()
    expect(state.cautions).toEqual([])
    expect(requests()).toBe(1)
  })

  test('draws with a caution, and a red chip, when the downwind wind beats the canopy', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await setValue(page, 'forecast-hour', '1')
    await expect(page.locator('#forecast-time')).toHaveText(/10:00/)
    const state = await readState(page)
    expect(state.points).toBe(4)
    expect(state.cautions).toEqual([expect.stringMatching(/downwind/i)])
    expect(state.redChips).toEqual(['downWind'])
  })

  test('lets a leg be edited, refuses a final wind at canopy speed, and goes back to the forecast', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    // In mph the 20 typed below is exactly the canopy's speed
    await chooseUnit(page, 'mph')
    await page.tap('.leg-chip[data-leg="final"]')
    expect(await isOpen(page, 'winds-dialog')).toBe(true)
    await expect(page.locator('#wind-final-speed')).toBeFocused()

    await setValue(page, 'wind-final-speed', '20')
    let state = await readState(page)
    expect(state.points).toBe(0)
    expect(state.warning).toMatch(/no headway/)
    expect(state.note).toMatch(/edited by hand/)

    await page.click('#use-forecast')
    state = await readState(page)
    expect(state.points).toBe(4)
    expect(state.note).toMatch(/from the forecast/)

    await page.click('#winds-dialog button[type=submit]')
    expect(await isOpen(page, 'winds-dialog')).toBe(false)
  })

  test('keeps the forecast\'s exact speed when only a direction is edited', async ({ page }) => {
    const nearCanopy = structuredClone(forecast)
    for (const [key, values] of Object.entries(nearCanopy.hourly)) {
      if (key.startsWith('wind_speed')) values.splice(0, values.length, 19.6, 19.6, 19.6)
    }
    await openPage(page, async route => await answer(route, nearCanopy))
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await chooseUnit(page, 'mph')
    expect((await readState(page)).points).toBe(4)
    await setValue(page, 'wind-final-from', '70')
    // 19.6 mph would round to 20 and be refused if the edit re-read the rounded speed
    expect((await readState(page)).points).toBe(4)
  })

  test('changing drop zone fetches that drop zone\'s forecast', async ({ page }) => {
    const requests = await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await chooseDropZone(page, 'Hinton')
    await expect.poll(requests).toBe(2)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  })

  test('settings change the pattern, and credit Open-Meteo', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await setValue(page, 'forecast-hour', '1')
    expect((await readState(page)).cautions).toHaveLength(1)

    await page.tap('#settings-button')
    expect(await isOpen(page, 'settings-dialog')).toBe(true)
    await expect(page.locator('#settings-dialog a[href="https://open-meteo.com/"]')).toBeVisible()
    await setValue(page, 'canopy-speed', '30')
    expect((await readState(page)).cautions).toEqual([])
    await expect(page.locator('#top-panel a[href="https://open-meteo.com/"]')).toBeAttached()
  })

  test('fractional values don\'t stop the dialogs closing', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await page.tap('#settings-button')
    await page.fill('#glide-ratio', '2.7')
    await page.fill('#canopy-speed', '21.5')
    await page.click('#settings-dialog button[type=submit]')
    expect(await isOpen(page, 'settings-dialog')).toBe(false)

    await page.tap('.leg-chip[data-leg="base"]')
    await page.fill('#wind-base-speed', '9.5')
    await page.click('#winds-dialog button[type=submit]')
    expect(await isOpen(page, 'winds-dialog')).toBe(false)
  })

  test('a tap outside a dialog closes it, and the slider reads out its time', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await page.tap('#settings-button')
    await page.mouse.click(5, 5)
    expect(await isOpen(page, 'settings-dialog')).toBe(false)
    await expect(page.locator('#forecast-hour')).toHaveAttribute('aria-valuetext', /09:00/)
  })

  test('a blank height warns, and putting it back redraws from the forecast', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await setValue(page, 'base-height', '')
    expect((await readState(page)).warning).toMatch(/Heights/)
    await setValue(page, 'base-height', '600')
    const state = await readState(page)
    expect(state.points).toBe(4)
    expect(state.note).toMatch(/from the forecast/)
    await setValue(page, 'forecast-hour', '2')
    await expect(page.locator('#forecast-time')).toHaveText(/11:00/)
    expect(errors).toEqual([])
  })

  test('tapping the map moves the landing point and redraws', async ({ page }) => {
    await openPage(page)
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    const marker = page.locator('.leaflet-marker-icon')
    const before = await marker.boundingBox()
    await page.mouse.click(200, 650)
    await expect.poll(async () => (await marker.boundingBox())?.y).not.toBe(before?.y)
    expect((await readState(page)).points).toBe(4)
  })
})

test.describe('without the forecast', () => {
  test('asks for winds, without warnings, then draws the typed winds', async ({ page }) => {
    await openPage(page, async route => { await route.fulfill({ status: 500, body: 'down' }) })
    await expect(page.locator('#forecast-time')).toHaveText('unavailable')
    let state = await readState(page)
    expect(state.note).toMatch(/isn't available/)
    expect(state.warning).toBeNull()
    expect(state.points).toBe(0)
    for (const leg of legs) {
      await setValue(page, `wind-${leg}-speed`, '10')
      await setValue(page, `wind-${leg}-from`, '60')
    }
    state = await readState(page)
    expect(state.points).toBe(4)
  })

  test('never leaves another drop zone\'s winds drawn when its forecast fails', async ({ page }) => {
    const hintonFails = heldForecast(async route => { await route.fulfill({ status: 500, body: 'down' }) })
    await openPage(page, async (route, request) => {
      if (request === 1) return await answer(route)
      await hintonFails.handler(route)
    })
    await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
    await chooseDropZone(page, 'Hinton')
    // "Use forecast" while Hinton loads must not bring back Langar's winds
    await page.evaluate(() => document.getElementById('use-forecast')?.click())
    const loading = await readState(page)
    expect(loading.note).toMatch(/Loading/)
    expect(loading.points).toBe(0)
    expect(loading.chips.every(chip => chip.endsWith('–'))).toBe(true)
    hintonFails.release()
    await expect(page.locator('#forecast-time')).toHaveText('unavailable')
    const state = await readState(page)
    expect(state.points).toBe(0)
    expect(state.chips.every(chip => chip.endsWith('–'))).toBe(true)
    const inputs = await page.locator('#winds-dialog input[type=number]').evaluateAll(all => all.map(input => (input as HTMLInputElement).value))
    expect(inputs).toEqual(['', '', '', '', '', ''])
  })

  test('keeps winds typed in while the forecast was loading', async ({ page }) => {
    const held = heldForecast()
    await openPage(page, held.handler)
    // Still loading: the slider stays disabled until the forecast arrives
    await expect(page.locator('#forecast-hour')).toBeDisabled()
    for (const leg of legs) {
      await setValue(page, `wind-${leg}-speed`, '5')
      await setValue(page, `wind-${leg}-from`, '90')
    }
    await expect(page.locator('#forecast-hour')).toBeDisabled()
    held.release()
    await expect(page.locator('#forecast-hour')).toBeEnabled()
    const state = await readState(page)
    expect(state.chips.every(chip => chip.endsWith(' 5 knots 90°'))).toBe(true)
    expect(state.note).toMatch(/edited by hand/)
  })
})
