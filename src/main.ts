import 'bootstrap/dist/css/bootstrap.min.css'
import { createPatternMap } from './map'
import './style.css'
import { DEFAULT_DROP_ZONE, DROP_ZONES, type DropZone } from './dropZones'
import { fetchForecast, windBetween, type ForecastHour } from './forecast'
import { createHourChart } from './hourChart'
import { forecastPosition, nearestDropZone, NEAR_KM, sortByDistance } from './location'
import { computePattern, LEG_NAMES, LEGS, legHeights, type LatLng, type Leg, type PatternInputs, type PatternResult, type Wind } from './pattern'
import { createPicker } from './picker'
import { DEFAULT_SPEED_UNIT, isSpeedUnit, speedFigure, speedText, toMph, type SpeedUnit } from './speedUnits'

const legName = (leg: Leg): string => LEG_NAMES[leg].charAt(0).toUpperCase() + LEG_NAMES[leg].slice(1)
/** Directions are shown 0–359°, whatever was typed. */
const direction = (degrees: number): string => (((Math.round(degrees) % 360) + 360) % 360).toFixed(0)

function byId<T extends HTMLElement> (id: string): T {
  const element = document.getElementById(id)
  if (element === null) throw new Error(`#${id} is missing from the page`)
  return element as T
}

// Storage can throw (blocked site data); the page must still work without it
function load (key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function store (key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {}
}

// ── Settings kept as typed, remembered between visits (pattern hand and style only for the session) ──
const rememberedSettings = ['glide-ratio', 'downwind-height', 'base-height', 'final-height']
const sessionSettings = ['right-hand-pattern', 'straight-flight']

for (const id of [...rememberedSettings, ...sessionSettings]) {
  const field = byId<HTMLInputElement>(id)
  const isCheckbox = field.type === 'checkbox'
  const storage = (): Storage => (rememberedSettings.includes(id) ? localStorage : sessionStorage)
  // Storage can throw (blocked site data); the page must still work without it
  try {
    const saved = storage().getItem(id)
    if (saved !== null && saved !== '') {
      if (isCheckbox) field.checked = saved === 'true'
      else field.value = saved
    }
  } catch {}
  field.addEventListener('change', () => {
    try {
      storage().setItem(id, isCheckbox ? String(field.checked) : field.value)
    } catch {}
  })
}

// ── Speeds: held in mph, shown and typed in the chosen unit ─────────────────────────
const savedUnit = load('speed-unit')
let speedUnit: SpeedUnit = isSpeedUnit(savedUnit) ? savedUnit : DEFAULT_SPEED_UNIT
const unitChoices = byId('speed-units')
const canopyField = byId<HTMLInputElement>('canopy-speed')
// Always saved in mph. The old page's `canopy-speed` could be in any unit, so it isn't used
const CANOPY_KEY = 'canopy-speed-mph'
const savedCanopy = parseFloat(load(CANOPY_KEY) ?? '')
let canopyMph = Number.isFinite(savedCanopy) ? savedCanopy : 20
canopyField.addEventListener('input', () => { canopyMph = toMph(parseFloat(canopyField.value), speedUnit) })
canopyField.addEventListener('change', () => { store(CANOPY_KEY, Number.isFinite(canopyMph) ? String(canopyMph) : null) })

// ── Where we're planning: a listed drop zone, or "my location" ─────────────────────
const MY_LOCATION = 'my-location'
function defaultZone (): DropZone {
  const zone = DROP_ZONES.find(z => z.value === DEFAULT_DROP_ZONE) ?? DROP_ZONES[0]
  if (zone === undefined) throw new Error('No drop zones are listed')
  return zone
}
const firstZone = defaultZone()
// The last drop zone used; one that has since been removed falls back to the default
const savedZone = load('location-dropdown')
let placeValue = DROP_ZONES.some(zone => zone.value === savedZone) && savedZone !== null ? savedZone : firstZone.value
let myPosition: LatLng | undefined
let lastLocated: LatLng | undefined

interface Place { name: string, landing: LatLng, forecastAt: LatLng, approximate: boolean, remembered: boolean }

/** Landing points tapped on the map, remembered per drop zone on this device. */
const landingKey = (value: string): string => `landing-point:${value}`
function rememberedLanding (value: string): LatLng | undefined {
  try {
    const point = JSON.parse(load(landingKey(value)) ?? 'null') as Partial<LatLng> | null
    return typeof point?.lat === 'number' && typeof point.lng === 'number' ? { lat: point.lat, lng: point.lng } : undefined
  } catch { return undefined }
}

function currentPlace (): Place {
  if (placeValue === MY_LOCATION && myPosition !== undefined) {
    return { name: '📍 My location', landing: myPosition, forecastAt: forecastPosition(myPosition), approximate: false, remembered: false }
  }
  const zone = DROP_ZONES.find(z => z.value === placeValue) ?? firstZone
  const remembered = rememberedLanding(zone.value)
  return { name: zone.name, landing: remembered ?? zone.coordinates, forecastAt: zone.coordinates, approximate: zone.approximate === true, remembered: remembered !== undefined }
}

const numberValue = (id: string): number => parseFloat(byId<HTMLInputElement>(id).value)
const checked = (id: string): boolean => byId<HTMLInputElement>(id).checked

type Settings = Omit<PatternInputs, 'winds'>
function readSettings (): Settings {
  return {
    canopySpeed: canopyMph,
    glideRatio: numberValue('glide-ratio'),
    downWindHeight: numberValue('downwind-height'),
    baseHeight: numberValue('base-height'),
    finalHeight: numberValue('final-height'),
    rightHandPattern: checked('right-hand-pattern'),
    straightFlight: checked('straight-flight'),
    speedUnit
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
const hourPicker = byId('hour-picker')
const hourWind = byId('hour-wind')
const hourChart = createHourChart(byId('hour-chart'), hourWind)
const hourSteps: Array<[HTMLButtonElement, number]> = [[byId<HTMLButtonElement>('hour-earlier'), -1], [byId<HTMLButtonElement>('hour-later'), 1]]
const windSourceNote = byId('wind-source')
const windsDialog = byId<HTMLDialogElement>('winds-dialog')
// Ids are lowercase for the HTML linter: wind-downwind-speed, wind-base-from, …
const windInput = (leg: Leg, part: 'speed' | 'from'): HTMLInputElement => byId<HTMLInputElement>(`wind-${leg.toLowerCase()}-${part}`)

function hourLabel (hour: ForecastHour): string {
  // Open-Meteo gives local time at the drop zone, without an offset
  const day = new Date(`${hour.time}:00`).toLocaleDateString('en-GB', { weekday: 'short' })
  return `${day} ${hour.time.slice(11, 16)}`
}

/** Shows the winds in the dialog, rounded; `winds` keeps them in mph at full precision. */
function showWindsInDialog (): void {
  for (const leg of LEGS) {
    const { speed, from } = winds[leg]
    windInput(leg, 'speed').value = speedFigure(speed, speedUnit)
    windInput(leg, 'from').value = Number.isFinite(from) ? direction(from) : ''
  }
}

/** Puts the dialogs' labels, canopy speed and winds into the chosen unit; `update` does the rest. */
function showSpeedUnit (): void {
  for (const choice of unitChoices.querySelectorAll('input')) choice.checked = choice.value === speedUnit
  for (const label of document.querySelectorAll('.speed-unit')) label.textContent = speedUnit
  for (const leg of LEGS) windInput(leg, 'speed').setAttribute('aria-label', `${legName(leg)} wind speed, ${speedUnit}`)
  canopyField.value = speedFigure(canopyMph, speedUnit, 1)
  showWindsInDialog()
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
    forecastHours = await fetchForecast(currentPlace().forecastAt, request.signal)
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
const patternMap = createPatternMap(byId('map'), currentPlace().landing)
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

const dropZoneButton = byId('dz-button')
const locationStatus = byId('location-status')
const landingNote = byId('landing-note')

function showLocationStatus (text: string | null): void {
  locationStatus.textContent = text ?? ''
  locationStatus.hidden = text === null
}

function updatePlace (): void {
  const place = currentPlace()
  dropZoneButton.textContent = `${place.name} ▾`
  dropZoneButton.setAttribute('aria-label', `Drop zone: ${place.name}. Change it.`)
  landingNote.hidden = !place.approximate || place.remembered
  landingNote.textContent = 'This drop zone\'s landing point is approximate: tap the map on your landing area.'
}

function update (): void {
  const settings = readSettings()
  const result = computePattern(patternMap.landing(), { ...settings, winds })
  lastResult = result
  patternMap.draw(result)
  windSourceNote.textContent = windSourceText()
  updateHourPicker(settings)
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
      ? `${legName(leg)} ${speedText(wind.speed, speedUnit)} ${direction(wind.from)}°`
      : `${legName(leg)} –`
    chip.classList.toggle('too-strong', known && wind.speed >= settings.canopySpeed)
    chip.setAttribute('aria-label', `${legName(leg)} wind: ${known ? `${speedText(wind.speed, speedUnit)} from ${direction(wind.from)} degrees` : 'not set'}. Change it.`)
  }
  updateWindsDialog(settings)
}

function updateHourPicker (settings: Settings): void {
  // Keep its place while a forecast loads, so the panel doesn't jump
  hourPicker.hidden = forecastHours.length === 0 && windSource !== 'loading'
  for (const [button] of hourSteps) button.disabled = hourSlider.disabled
  hourChart.draw(forecastHours, settings.downWindHeight, settings.canopySpeed, settings.speedUnit)
  hourChart.select(Number(hourSlider.value))
  hourSlider.setAttribute('aria-valuetext', `${forecastTime.textContent ?? ''}. ${hourWind.textContent ?? ''}`)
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

// ── Choosing a drop zone, or using my location ──────────────────────────────────────
// Each choice bumps this, so a location answer that arrives after another choice is ignored
let choiceCount = 0

function choosePlace (value: string): void {
  choiceCount += 1
  placeValue = value
  if (value !== MY_LOCATION) store('location-dropdown', value)
  updatePlace()
  patternMap.moveLanding(currentPlace().landing, true)
  void loadForecast()
}

function locationError (error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) return 'Location is turned off for this site: allow it in your browser, or choose a drop zone.'
  if (error.code === error.TIMEOUT) return 'Finding your location took too long: try again, or choose a drop zone.'
  return 'Your location isn\'t available right now: try again, or choose a drop zone.'
}

async function getPosition (): Promise<LatLng> {
  if (!window.isSecureContext || !('geolocation' in navigator)) {
    throw new Error('This browser can\'t share your location here: choose a drop zone instead.')
  }
  return await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      p => { resolve({ lat: p.coords.latitude, lng: p.coords.longitude }) },
      error => { reject(new Error(locationError(error))) },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 })
  })
}

/** Picks the nearest drop zone within NEAR_KM; otherwise plans where you are. */
async function useMyLocation (): Promise<void> {
  showLocationStatus('Finding your location…')
  const asked = ++choiceCount
  let position: LatLng
  try {
    position = await getPosition()
  } catch (error) {
    if (asked === choiceCount) showLocationStatus(error instanceof Error ? error.message : String(error))
    return
  }
  // A drop zone was chosen, or location asked for again, while this one was finding the position
  if (asked !== choiceCount) return
  lastLocated = position
  const near = nearestDropZone(position, DROP_ZONES)
  if (near !== null) {
    showLocationStatus(`You're at ${near.zone.name} (${near.km.toFixed(1)} km away).`)
    choosePlace(near.zone.value)
    return
  }
  myPosition = position
  const nearest = sortByDistance(position, DROP_ZONES)[0]
  showLocationStatus(`No drop zone within ${NEAR_KM} km${nearest === undefined ? '' : ` (the nearest is ${nearest.zone.name}, ${nearest.km.toFixed(0)} km away)`}: planning where you are.`)
  choosePlace(MY_LOCATION)
}

const picker = createPicker({
  zones: DROP_ZONES,
  current: () => placeValue,
  position: () => lastLocated,
  onChoose: value => {
    showLocationStatus(null)
    choosePlace(value)
  },
  onLocate: useMyLocation
})
dropZoneButton.addEventListener('click', picker.open)
byId('locate-button').addEventListener('click', () => { void useMyLocation() })

patternMap.onImagery(showing => { byId('imagery-note').hidden = showing })

// ── Events ─────────────────────────────────────────────────────────────────────────
patternMap.onTap(() => {
  if (placeValue === MY_LOCATION && myPosition !== undefined) {
    // "My location" is just this visit; a tap far enough away to round differently gets its own forecast
    const before = forecastPosition(myPosition)
    myPosition = patternMap.landing()
    const after = forecastPosition(myPosition)
    if (before.lat !== after.lat || before.lng !== after.lng) {
      updatePlace()
      void loadForecast()
      return
    }
  } else {
    // Remember where this drop zone's landing area is
    store(landingKey(placeValue), JSON.stringify(patternMap.landing()))
  }
  updatePlace()
  update()
})

byId('reset-landing').addEventListener('click', () => {
  if (placeValue === MY_LOCATION) return
  store(landingKey(placeValue), null)
  updatePlace()
  patternMap.moveLanding(currentPlace().landing, true)
  update()
})

hourSlider.addEventListener('input', () => {
  useForecast()
  update()
})
for (const [button, step] of hourSteps) {
  button.addEventListener('click', () => {
    // The slider keeps the value within the forecast
    hourSlider.value = String(Number(hourSlider.value) + step)
    hourSlider.dispatchEvent(new Event('input'))
    hourSlider.dispatchEvent(new Event('change'))
  })
}
// Once the slider is let go, bring the new pattern back into view
hourSlider.addEventListener('change', () => patternMap.fit(lastResult))

for (const id of ['canopy-speed', ...rememberedSettings, ...sessionSettings]) {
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
      const typed = parseFloat(windInput(leg, part).value)
      winds = { ...winds, [leg]: { ...winds[leg], [part]: part === 'speed' ? toMph(typed, speedUnit) : typed } }
      windSource = 'edited'
      update()
    })
  }
}

unitChoices.addEventListener('change', event => {
  const chosen = (event.target as HTMLInputElement).value
  if (!isSpeedUnit(chosen)) return
  speedUnit = chosen
  store('speed-unit', speedUnit)
  showSpeedUnit()
  update()
})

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

updatePlace()
showSpeedUnit()
update()
void loadForecast()
