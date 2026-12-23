import { expect, test, type Page } from '@playwright/test'
import { answer, chooseUnit, heldForecast, openPage, readState, setValue, steadyForecast } from './helpers'

const windFields = (part: 'speed' | 'from'): string => `#winds-dialog input[id$="-${part}"]`

async function openSteady (page: Page, ...speeds: Parameters<typeof steadyForecast>): Promise<void> {
  await openPage(page, async route => { await answer(route, steadyForecast(...speeds)) })
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
}

const values = async (page: Page, fields: string): Promise<string[]> => {
  const all: string[] = await page.locator(fields).evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value))
  return all
}

/** The drawn pattern, once the map has stopped zooming to it. */
async function settledRoute (page: Page): Promise<string | null> {
  const route = page.locator('path.leaflet-interactive:not([stroke-dasharray])')
  let last = ''
  await expect.poll(async () => {
    const before = last
    last = await route.getAttribute('d') ?? ''
    return last !== '' && last === before
  }, { intervals: [400] }).toBe(true)
  return last
}

const shown = [
  { unit: 'knots', wind: '9', text: '9 knots', canopy: '17.4', hour: 'Ground 9 knots, 1000 ft 9 knots. Dashed: canopy, 17.4 knots.' },
  { unit: 'mph', wind: '10', text: '10 mph', canopy: '20', hour: 'Ground 10 mph, 1000 ft 10 mph. Dashed: canopy, 20 mph.' },
  { unit: 'km/h', wind: '16', text: '16 km/h', canopy: '32.2', hour: 'Ground 16 km/h, 1000 ft 16 km/h. Dashed: canopy, 32.2 km/h.' }
] as const

test('starts in knots', async ({ page }) => {
  await openSteady(page, 10)
  await expect(page.locator('#speed-units input:checked')).toHaveValue('knots')
  await expect(page.locator('.leg-chip').first()).toHaveText('Downwind 9 knots 60°')
  await expect(page.locator('#canopy-speed')).toHaveValue('17.4')
})

for (const { unit, wind, text, canopy, hour } of shown) {
  test(`shows every speed in ${unit}`, async ({ page }) => {
    await openSteady(page, 10)
    // Away from the default first, so choosing knots is a change too
    await chooseUnit(page, unit === 'km/h' ? 'mph' : 'km/h')
    await chooseUnit(page, unit)
    await expect(page.locator('.leg-chip')).toHaveText([`Downwind ${text} 60°`, `Base ${text} 60°`, `Final ${text} 60°`])
    await expect(page.locator('.leg-chip').last()).toHaveAttribute('aria-label', `Final wind: ${text} from 60 degrees. Change it.`)
    expect(await values(page, windFields('speed'))).toEqual([wind, wind, wind])
    expect(await values(page, windFields('from'))).toEqual(['60', '60', '60'])
    await expect(page.locator('#winds-dialog th .speed-unit')).toHaveText(unit)
    await expect(page.locator('#wind-base-speed')).toHaveAttribute('aria-label', `Base wind speed, ${unit}`)
    await expect(page.locator('label[for="canopy-speed"]')).toHaveText(`Canopy speed (${unit})`)
    await expect(page.locator('#canopy-speed')).toHaveValue(canopy)
    await expect(page.locator('#hour-wind')).toHaveText(hour)
    await expect(page.locator('#forecast-hour')).toHaveAttribute('aria-valuetext', `Thu 09:00. ${hour}`)
  })
}

test('switching units never moves the pattern or the wind chart', async ({ page }) => {
  await openSteady(page, 24, 10)
  // The forecast is over the canopy speed at every height; a lighter final still draws
  await setValue(page, 'wind-final-speed', '7.3')
  const route = await settledRoute(page)
  const chart = async (): Promise<string> => {
    const drawn: string = await page.locator('#hour-chart svg').innerHTML()
    return drawn
  }
  const bars = await chart()
  for (const [unit, speed] of [['mph', '24 mph'], ['km/h', '39 km/h'], ['knots', '21 knots'], ['mph', '24 mph'], ['knots', '21 knots']] as const) {
    await chooseUnit(page, unit)
    const state = await readState(page)
    expect(state.redChips).toEqual(['downWind', 'base'])
    expect(state.chips.slice(0, 2)).toEqual([`Downwind ${speed} 60°`, `Base ${speed} 60°`])
    expect(state.cautions).toEqual([expect.stringContaining(`downwind (${speed})`), expect.stringContaining(`base (${speed})`)])
    expect(state.note).toMatch(/edited by hand/)
    expect(await settledRoute(page)).toBe(route)
    expect(await chart()).toBe(bars)
  }
})

test('switching units keeps a wind just under the canopy speed, though both round the same', async ({ page }) => {
  await openSteady(page, 19.6)
  for (const [unit, wind] of [['mph', '20'], ['km/h', '32'], ['knots', '17']] as const) {
    await chooseUnit(page, unit)
    expect(await values(page, windFields('speed'))).toEqual([wind, wind, wind])
    const state = await readState(page)
    expect(state.points).toBe(4)
    expect(state.redChips).toEqual([])
    expect(state.note).toMatch(/from the forecast/)
  }
})

test('converts winds typed by hand, and keeps blanks blank', async ({ page }) => {
  await openSteady(page, 10)
  await setValue(page, 'wind-base-speed', '10')
  await setValue(page, 'wind-base-from', '135')
  await chooseUnit(page, 'km/h')
  await expect(page.locator('.leg-chip[data-leg="base"]')).toHaveText('Base 19 km/h 135°')
  await chooseUnit(page, 'mph')
  await expect(page.locator('.leg-chip[data-leg="base"]')).toHaveText('Base 12 mph 135°')
  await setValue(page, 'wind-base-speed', '')
  await setValue(page, 'canopy-speed', '')
  await chooseUnit(page, 'knots')
  await expect(page.locator('#wind-base-speed')).toHaveValue('')
  await expect(page.locator('#canopy-speed')).toHaveValue('')
  await expect(page.locator('.leg-chip[data-leg="base"]')).toHaveText('Base –')
  await setValue(page, 'canopy-speed', '20')
  await setValue(page, 'wind-base-speed', '0')
  await expect(page.locator('.leg-chip[data-leg="base"]')).toHaveText('Base 0 knots 135°')
  expect((await readState(page)).points).toBe(4)
})

test('a canopy speed saved in mph is converted, and one typed in knots comes back', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded') === null) {
      localStorage.setItem('canopy-speed-mph', '24')
      sessionStorage.setItem('seeded', 'yes')
    }
  })
  await openSteady(page, 10)
  await expect(page.locator('#canopy-speed')).toHaveValue('20.9')
  await page.tap('#settings-button')
  await page.fill('#canopy-speed', '15')
  await page.locator('#canopy-speed').blur()
  await page.reload()
  await expect(page.locator('#canopy-speed')).toHaveValue('15')
  await chooseUnit(page, 'mph')
  await page.reload()
  await expect(page.locator('#speed-units input:checked')).toHaveValue('mph')
  await expect(page.locator('#canopy-speed')).toHaveValue('17.3')
})

test('goes back to knots when the saved unit is not one it knows', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('speed-unit', 'furlongs') })
  await openSteady(page, 10)
  await expect(page.locator('#speed-units input:checked')).toHaveValue('knots')
  await expect(page.locator('.leg-chip').first()).toHaveText('Downwind 9 knots 60°')
})

test('switches units while the forecast loads, for the forecast and for winds typed meanwhile', async ({ page }) => {
  const held = heldForecast(async route => { await answer(route, steadyForecast(10)) })
  await openPage(page, held.handler)
  await setValue(page, 'wind-final-speed', '5')
  await chooseUnit(page, 'km/h')
  await expect(page.locator('#forecast-hour')).toBeDisabled()
  await expect(page.locator('.leg-chip').first()).toHaveText('Downwind –')
  await expect(page.locator('#wind-final-speed')).toHaveValue('9')
  held.release()
  await expect(page.locator('#forecast-hour')).toBeEnabled()
  await expect(page.locator('#hour-wind')).toHaveText(/^Ground 16 km\/h/)
  await page.evaluate(() => document.getElementById('use-forecast')?.click())
  await expect(page.locator('.leg-chip').first()).toHaveText('Downwind 16 km/h 60°')
})

test('coming back to the page shows the unit and canopy speed it uses, not what the browser remembers', async ({ page }) => {
  await openSteady(page, 10)
  // A second visit makes the changes, so the first is remembered with what it showed before them
  await page.goto('/terms.html')
  await page.goto('/')
  await chooseUnit(page, 'mph')
  await setValue(page, 'canopy-speed', '30')
  await page.locator('#canopy-speed').dispatchEvent('change')
  await page.goBack()
  await page.goBack()
  await expect(page.locator('#hour-wind')).toHaveText('Ground 10 mph, 1000 ft 10 mph. Dashed: canopy, 30 mph.')
  await expect(page.locator('#speed-units input:checked')).toHaveValue('mph')
  await expect(page.locator('#canopy-speed')).toHaveValue('30')
})

test.describe('on a 320 px phone', () => {
  test.use({ viewport: { width: 320, height: 568 } })

  for (const { unit } of shown) {
    test(`the dialogs fit in ${unit}, with buttons big enough to tap`, async ({ page }) => {
      await openSteady(page, 10)
      await chooseUnit(page, unit)
      const overflow = async (id: string): Promise<number> => {
        const extra: number = await page.locator(id).evaluate(dialog => dialog.scrollWidth - dialog.clientWidth)
        return extra
      }
      await page.tap('.leg-chip')
      expect(await overflow('#winds-dialog')).toBe(0)
      await page.click('#winds-dialog button[type=submit]')
      await page.tap('#settings-button')
      expect(await overflow('#settings-dialog')).toBe(0)
      for (const button of await page.locator('#speed-units label').all()) {
        expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      }
    })
  }
})
