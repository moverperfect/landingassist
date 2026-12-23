import type { Page, Route } from '@playwright/test'

const series = (h0: number, h1: number, h2: number): number[] => [h0, h1, h2]

/**
 * Made-up figures in Open-Meteo's response shape. Hour 0 (09:00) is light; hour 1 (10:00)
 * has 24 mph on downwind, faster than the default 20 mph canopy; hour 2 (11:00) is from the south.
 */
export const forecast = {
  elevation: 30,
  hourly: {
    time: ['2026-12-03T09:00', '2026-12-03T10:00', '2026-12-03T11:00'],
    wind_speed_10m: series(6, 8, 6),
    wind_direction_10m: series(60, 60, 180),
    wind_speed_80m: series(8, 12, 8),
    wind_direction_80m: series(60, 60, 180),
    wind_speed_120m: series(9, 16, 9),
    wind_direction_120m: series(60, 60, 180),
    wind_speed_180m: series(10, 22, 10),
    wind_direction_180m: series(60, 60, 180),
    wind_speed_975hPa: series(11, 26, 11),
    wind_direction_975hPa: series(60, 60, 180),
    geopotential_height_975hPa: series(330, 330, 330),
    wind_speed_950hPa: series(12, 28, 12),
    wind_direction_950hPa: series(60, 60, 180),
    geopotential_height_950hPa: series(530, 530, 530),
    wind_speed_925hPa: series(13, 30, 13),
    wind_direction_925hPa: series(60, 60, 180),
    geopotential_height_925hPa: series(780, 780, 780)
  }
}

/** The fixture with the same made-up wind speed, in mph, at every height; `h1` is for its second hour. */
export function steadyForecast (h0: number, h1 = h0): typeof forecast {
  const hourly = Object.fromEntries(Object.entries(forecast.hourly).map(([name, values]) =>
    [name, name.startsWith('wind_speed') ? series(h0, h1, h0) : values]))
  return { elevation: forecast.elevation, hourly: hourly as unknown as typeof forecast.hourly }
}

export async function answer (route: Route, body: unknown = forecast): Promise<void> {
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
}

export const ESRI_TILES = 'https://ibasemaps-api.arcgis.com/**'

// A 1×1 grey PNG, served for every map tile
const tile = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4BwAA2wDam5wNaAAAAABJRU5ErkJggg==', 'base64')

/**
 * A forecast response held back until `release()`, to act while the page is still loading.
 * `respond` answers once released: the fixture by default.
 */
export function heldForecast (respond: (route: Route) => Promise<void> = answer): { handler: (route: Route) => Promise<void>, release: () => void } {
  let release = (): void => {}
  const released = new Promise<void>(resolve => { release = resolve })
  return {
    handler: async route => {
      await released
      await respond(route)
    },
    release: () => release()
  }
}

/**
 * Answers Open-Meteo requests with `handler` (the fixture by default), map tiles with a blank
 * tile and the analytics beacon with an empty script, so tests never reach those services.
 * Returns a count of the forecast requests.
 */
export async function stubForecast (page: Page, handler?: (route: Route, request: number) => Promise<void>): Promise<() => number> {
  await page.route(ESRI_TILES, async route => {
    await route.fulfill({ status: 200, contentType: 'image/png', body: tile })
  })
  await page.route('https://static.cloudflareinsights.com/**', async route => {
    await route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
  })
  let requests = 0
  await page.route('https://api.open-meteo.com/**', async route => {
    requests += 1
    await (handler === undefined ? answer(route) : handler(route, requests))
  })
  return () => requests
}

/** Opens the page with the forecast stubbed, and waits for the first forecast to settle. */
export async function openPage (page: Page, handler?: (route: Route, request: number) => Promise<void>): Promise<() => number> {
  const requests = await stubForecast(page, handler)
  await page.goto('/')
  return requests
}

export interface PageState {
  /** Points in the drawn landing pattern: 4 when drawn, 0 when not. */
  points: number
  warning: string | null
  cautions: string[]
  chips: string[]
  redChips: string[]
  note: string
  time: string
}

/** What the page shows right now, read from the DOM and the SVG Leaflet draws. */
export async function readState (page: Page): Promise<PageState> {
  const state: PageState = await page.evaluate(() => {
    const text = (id: string): string => document.getElementById(id)?.textContent ?? ''
    const hidden = (id: string): boolean => document.getElementById(id)?.hidden ?? true
    const d = document.querySelector('path.leaflet-interactive:not([stroke-dasharray])')?.getAttribute('d') ?? ''
    // Leaflet draws an empty line as "M0 0"
    const numbers = d === 'M0 0' ? [] : (d.match(/-?[0-9.]+/g) ?? [])
    const chips = [...document.querySelectorAll<HTMLElement>('.leg-chip')]
    return {
      points: Math.floor(numbers.length / 2),
      warning: hidden('pattern-warning') ? null : text('pattern-warning'),
      cautions: hidden('pattern-cautions') ? [] : [...document.querySelectorAll('#pattern-cautions li')].map(li => li.textContent ?? ''),
      chips: chips.map(chip => chip.textContent ?? ''),
      redChips: chips.filter(chip => chip.classList.contains('too-strong')).map(chip => chip.dataset.leg ?? ''),
      note: text('wind-source'),
      time: text('forecast-time')
    }
  })
  return state
}

/** Sets an input's value and fires `input`, as typing or dragging a slider would. */
export async function setValue (page: Page, id: string, value: string): Promise<void> {
  await page.evaluate(({ id, value }) => {
    const input = document.getElementById(id) as HTMLInputElement
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, { id, value })
}

/** Chooses a speed unit in Settings, as a user would. */
export async function chooseUnit (page: Page, unit: 'mph' | 'knots' | 'km/h'): Promise<void> {
  await page.tap('#settings-button')
  await page.locator('#speed-units label', { hasText: unit }).tap()
  await page.click('#settings-dialog button[type=submit]')
}

/** Whether a dialog is open. */
export async function isOpen (page: Page, id: string): Promise<boolean> {
  const open: boolean = await page.evaluate(id => (document.getElementById(id) as HTMLDialogElement).open, id)
  return open
}

/** Chooses a drop zone from the sheet, as a user would: open it, search, tap the row. */
export async function chooseDropZone (page: Page, name: string): Promise<void> {
  await page.click('#dz-button')
  await page.fill('#dz-search', name)
  await page.locator('#dz-list .dz-row', { hasText: name }).first().click()
}

/**
 * A made-up 48-hour forecast from 10:00 on Wednesday 2 December 2026, crossing two midnights.
 * Winds are light, except 30 mph at every height for the first 12 hours.
 */
export function twoDayForecast (): typeof forecast {
  const hours = Array.from({ length: 48 }, (_, i) => i)
  const hourly = Object.fromEntries(Object.entries(forecast.hourly).map(([name, values]) => [name, name === 'time'
    ? hours.map(i => new Date(Date.UTC(2026, 11, 2, 10 + i)).toISOString().slice(0, 16))
    : hours.map(i => name.startsWith('wind_speed') ? (i < 12 ? 30 : 8) : Number(values[0]))]))
  return { elevation: forecast.elevation, hourly: hourly as unknown as typeof forecast.hourly }
}
