import 'bootstrap/dist/css/bootstrap.min.css'
import { createPatternMap } from './map'
import './style.css'
import { DROP_ZONES } from './dropZones'
import { fetchForecast, windBetween, type ForecastHour } from './forecast'
import { computePattern, LEG_NAMES, LEGS, legHeights, type LatLng, type Leg, type PatternInputs, type PatternResult, type Wind } from './pattern'

// PROTOTYPE: drop zones from the seed, exported so the picker variants can add "My location"
export const dropZones: Array<{ name: string, value: string, type?: string, coordinates: LatLng }> = [...DROP_ZONES]
const legName = (leg: Leg): string => LEG_NAMES[leg].charAt(0).toUpperCase() + LEG_NAMES[leg].slice(1)
/** Directions are shown 0–359°, whatever was typed. */
const direction = (degrees: number): string => (((Math.round(degrees) % 360) + 360) % 360).toFixed(0)

function byId<T extends HTMLElement> (id: string): T {
  const element = document.getElementById(id)
  if (element === null) throw new Error(`#${id} is missing from the page`)
  return element as T
}

// ── Settings, remembered between visits (pattern hand and style only for the session) ──
const rememberedSettings = ['location-dropdown', 'canopy-speed', 'glide-ratio', 'downwind-height', 'base-height', 'final-height']
const sessionSettings = ['right-hand-pattern', 'straight-flight']

const dropZoneSelect = byId<HTMLSelectElement>('location-dropdown')
for (const dz of dropZones) dropZoneSelect.add(new Option(dz.name, dz.value))

for (const id of [...rememberedSettings, ...sessionSettings]) {
  const field = byId<HTMLInputElement | HTMLSelectElement>(id)
  const isCheckbox = field instanceof HTMLInputElement && field.type === 'checkbox'
  const storage = (): Storage => (rememberedSettings.includes(id) ? localStorage : sessionStorage)
  // The old page took canopy speed in any unit; it's mph now, so don't reuse the old value
  const key = id === 'canopy-speed' ? 'canopy-speed-mph' : id
  // Storage can throw (blocked site data); the page must still work without it
  try {
    const saved = storage().getItem(key)
    if (saved !== null && saved !== '') {
      if (isCheckbox) field.checked = saved === 'true'
      else field.value = saved
    }
  } catch {}
  field.addEventListener('change', () => {
    try {
      storage().setItem(key, isCheckbox && field instanceof HTMLInputElement ? String(field.checked) : field.value)
    } catch {}
  })
}
// A saved drop zone that has since been removed falls back to the first one
if (dropZoneSelect.selectedIndex < 0) dropZoneSelect.selectedIndex = 0

function selectedDropZone (): LatLng {
  return (dropZones.find(dz => dz.value === dropZoneSelect.value) ?? dropZones[0] ?? { coordinates: { lat: 52.8906, lng: -0.905659 } }).coordinates
}

const numberValue = (id: string): number => parseFloat(byId<HTMLInputElement>(id).value)
const checked = (id: string): boolean => byId<HTMLInputElement>(id).checked

type Settings = Omit<PatternInputs, 'winds'>
function readSettings (): Settings {
  return {
    canopySpeed: numberValue('canopy-speed'),
    glideRatio: numberValue('glide-ratio'),
    downWindHeight: numberValue('downwind-height'),
    baseHeight: numberValue('base-height'),
    finalHeight: numberValue('final-height'),
    rightHandPattern: checked('right-hand-pattern'),
    straightFlight: checked('straight-flight')
  }
}

// ── Winds: from the forecast for the chosen hour, or typed in for each leg ──────────
type WindSource = 'loading' | 'forecast' | 'edited' | 'unavailable'
const noWind: Wind = { speed: NaN, from: NaN }
let forecastHours: ForecastHour[] = []
let winds: Record<Leg, Wind> = { downWind: noWind, base: noWind, final: noWind }
let windSource: WindSource = 'loading'
let lastResult: PatternResult | undefined
// A function, so TypeScript doesn't narrow `windSource` across the forecast's await
const windsEdited = (): boolean => windSource === 'edited'

const hourSlider = byId<HTMLInputElement>('forecast-hour')
const forecastTime = byId<HTMLOutputElement>('forecast-time')
const windSourceNote = byId('wind-source')
const windsDialog = byId<HTMLDialogElement>('winds-dialog')
// Ids are lowercase for the HTML linter: wind-downwind-speed, wind-base-from, …
const windInput = (leg: Leg, part: 'speed' | 'from'): HTMLInputElement => byId<HTMLInputElement>(`wind-${leg.toLowerCase()}-${part}`)

function hourLabel (hour: ForecastHour): string {
  // Open-Meteo gives local time at the drop zone, without an offset
  const day = new Date(`${hour.time}:00`).toLocaleDateString('en-GB', { weekday: 'short' })
  return `${day} ${hour.time.slice(11, 16)}`
}

/** Shows the winds in the dialog, rounded; `winds` keeps them at full precision. */
function showWindsInDialog (): void {
  for (const leg of LEGS) {
    const { speed, from } = winds[leg]
    windInput(leg, 'speed').value = Number.isFinite(speed) ? speed.toFixed(0) : ''
    windInput(leg, 'from').value = Number.isFinite(from) ? direction(from) : ''
  }
}

function clearWinds (): void {
  winds = { downWind: noWind, base: noWind, final: noWind }
  showWindsInDialog()
}

function useForecast (): void {
  const hour = forecastHours[Number(hourSlider.value)]
  if (hour === undefined) return
  const heights = legHeights(readSettings())
  winds = { downWind: windBetween(hour, ...heights.downWind), base: windBetween(hour, ...heights.base), final: windBetween(hour, ...heights.final) }
  windSource = 'forecast'
  forecastTime.textContent = hourLabel(hour)
  hourSlider.setAttribute('aria-valuetext', hourLabel(hour))
  showWindsInDialog()
}

let forecastRequest: AbortController | undefined
async function loadForecast (): Promise<void> {
  forecastRequest?.abort()
  const request = new AbortController()
  forecastRequest = request
  // Winds belong to one drop zone: clear the last one's while this one loads
  forecastHours = []
  clearWinds()
  windSource = 'loading'
  hourSlider.disabled = true
  forecastTime.textContent = 'loading…'
  update()
  try {
    forecastHours = await fetchForecast(selectedDropZone(), request.signal)
    if (forecastHours.length === 0) throw new Error('The forecast had no winds in it.')
    hourSlider.max = String(forecastHours.length - 1)
    hourSlider.value = '0'
    hourSlider.disabled = false
    // Winds typed in while the forecast loaded win over it
    if (windsEdited()) {
      const first = forecastHours[0]
      forecastTime.textContent = first === undefined ? '' : hourLabel(first)
    } else {
      useForecast()
    }
    update()
    patternMap.fit(lastResult)
    return
  } catch (error) {
    if (request.signal.aborted) return
    forecastHours = []
    if (!windsEdited()) {
      clearWinds()
      windSource = 'unavailable'
    }
    forecastTime.textContent = 'unavailable'
    console.error(error)
  }
  update()
}

// ── Drawing ────────────────────────────────────────────────────────────────────────
const patternMap = createPatternMap(byId('map'), selectedDropZone())
const warning = byId('pattern-warning')
const cautions = byId('pattern-cautions')

function windSourceText (): string {
  const text: Record<WindSource, string> = {
    loading: 'Loading the forecast…',
    forecast: 'Winds from the forecast. Tap a leg below to change them.',
    edited: forecastHours.length > 0
      ? 'Winds edited by hand. Move the slider, or tap a leg and "Use forecast", to go back to the forecast.'
      : 'Winds entered by hand.',
    unavailable: 'The forecast isn\'t available: tap each leg below to enter its wind.'
  }
  return text[windSource]
}

function update (): void {
  const settings = readSettings()
  const result = computePattern(patternMap.landing(), { ...settings, winds })
  lastResult = result
  patternMap.draw(result)
  windSourceNote.textContent = windSourceText()
  // While loading, or until every leg has a wind typed in, there's nothing to warn about yet
  const missingWind = LEGS.some(leg => !Number.isFinite(winds[leg].speed) || !Number.isFinite(winds[leg].from))
  const waiting = windSource === 'loading' || (forecastHours.length === 0 && missingWind)
  warning.hidden = result.ok || waiting
  warning.textContent = result.ok ? '' : result.warning
  cautions.hidden = !result.ok || result.cautions.length === 0
  cautions.replaceChildren(...(result.ok ? result.cautions : []).map(text => Object.assign(document.createElement('li'), { textContent: text })))

  for (const chip of document.querySelectorAll<HTMLButtonElement>('.leg-chip')) {
    const leg = chip.dataset.leg as Leg
    const wind = winds[leg]
    const known = Number.isFinite(wind.speed) && Number.isFinite(wind.from)
    chip.textContent = known
      ? `${legName(leg)} ${wind.speed.toFixed(0)} mph ${direction(wind.from)}°`
      : `${legName(leg)} –`
    chip.classList.toggle('too-strong', known && wind.speed >= settings.canopySpeed)
    chip.setAttribute('aria-label', `${legName(leg)} wind: ${known ? `${wind.speed.toFixed(0)} mph from ${direction(wind.from)} degrees` : 'not set'}. Change it.`)
  }
  updateWindsDialog(settings)
}

function updateWindsDialog (settings: Settings): void {
  const heights = legHeights(settings)
  for (const leg of LEGS) {
    const row = windsDialog.querySelector(`tr[data-leg="${leg}"]`)
    if (row === null) continue
    const legHeightsLabel = row.querySelector('.leg-heights')
    const crab = row.querySelector('.leg-crab')
    if (legHeightsLabel !== null) legHeightsLabel.textContent = `${heights[leg][0]}–${heights[leg][1]} ft`
    if (crab !== null) crab.textContent = lastResult?.ok === true ? `${lastResult.crabAngles[leg].toFixed(0)}°` : '–'
  }
}

// ── Events ─────────────────────────────────────────────────────────────────────────
patternMap.onTap(update)

dropZoneSelect.addEventListener('change', () => {
  patternMap.moveLanding(selectedDropZone(), true)
  void loadForecast()
})

hourSlider.addEventListener('input', () => {
  useForecast()
  update()
})
// Once the slider is let go, bring the new pattern back into view
hourSlider.addEventListener('change', () => patternMap.fit(lastResult))

for (const id of rememberedSettings.concat(sessionSettings).filter(id => id !== 'location-dropdown')) {
  byId(id).addEventListener('input', () => {
    // Leg heights changed, so the forecast averages over different heights
    if (windSource === 'forecast') useForecast()
    update()
  })
}

for (const leg of LEGS) {
  for (const part of ['speed', 'from'] as const) {
    windInput(leg, part).addEventListener('input', () => {
      // Only the field typed in changes, so the other keeps its full forecast precision
      winds = { ...winds, [leg]: { ...winds[leg], [part]: parseFloat(windInput(leg, part).value) } }
      windSource = 'edited'
      update()
    })
  }
}

byId('use-forecast').addEventListener('click', () => {
  useForecast()
  update()
})

for (const chip of document.querySelectorAll<HTMLButtonElement>('.leg-chip')) {
  chip.addEventListener('click', () => {
    windsDialog.showModal()
    windInput(chip.dataset.leg as Leg, 'speed').focus()
  })
}

const settingsDialog = byId<HTMLDialogElement>('settings-dialog')
byId('settings-button').addEventListener('click', () => settingsDialog.showModal())

// A tap on the backdrop, outside the dialog's box, closes it
for (const dialog of [windsDialog, settingsDialog]) {
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close() })
}

update()
void loadForecast()

// PROTOTYPE: drop-zone picker and location variants, switched with ?variant=1|2|3
void import('./prototype/picker-variants').then(m => { m.mount({ dropZoneSelect, moveTo: (to: LatLng) => { patternMap.moveLanding(to, true) } }) })
