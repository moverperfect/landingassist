// PROTOTYPE (throwaway): three ways to bring Open-Meteo forecast winds into the page.
// Switch with ?variant=A|B|C or the floating bar (← → keys). Never merge this to main.
import L from 'leaflet'
import { computePattern, type LatLng, type PatternInputs } from '../pattern'
import { prototypeHooks } from '../main'
import { fetchForecast, windAt, windBetween, type Forecast, type Wind } from './forecast'
import { computeLayered } from './layered'

interface Ctx {
  map: L.Map
  marker: L.Marker
  redraw: () => void
  readInputs: () => PatternInputs
  selectedDropZone: () => LatLng
  dropZoneSelect: HTMLSelectElement
}

const VARIANTS = {
  A: 'Fill the form',
  B: 'Wind per leg',
  C: 'Timeline on the map'
} as const
type Key = keyof typeof VARIANTS

const ATTRIBUTION = '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>'
const fmt = (w: Wind): string => `${w.speed.toFixed(0)} mph from ${w.from.toFixed(0)}°`
const hourLabel = (iso: string): string => iso.slice(11, 16)
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, html = '', css = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag); e.innerHTML = html; if (css !== '') e.style.cssText = css; return e
}

export function mount (ctx: Ctx): void {
  const key = (new URLSearchParams(location.search).get('variant') ?? 'A').toUpperCase() as Key
  const current: Key = key in VARIANTS ? key : 'A'
  switcher(current)
  const run = { A: variantA, B: variantB, C: variantC }[current]
  run(ctx)
}

function switcher (current: Key): void {
  const keys = Object.keys(VARIANTS) as Key[]
  const go = (step: number): void => {
    const next = keys[(keys.indexOf(current) + step + keys.length) % keys.length]!
    const url = new URL(location.href); url.searchParams.set('variant', next); location.replace(url)
  }
  const bar = el('div', '', 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:2000;background:#111;color:#fff;border-radius:999px;padding:6px 10px;display:flex;gap:10px;align-items:center;box-shadow:0 4px 14px rgb(0 0 0 / 40%);font:14px system-ui')
  const prev = el('button', '←', 'background:none;border:0;color:#fff;font-size:18px;cursor:pointer')
  const next = el('button', '→', 'background:none;border:0;color:#fff;font-size:18px;cursor:pointer')
  prev.onclick = () => go(-1); next.onclick = () => go(1)
  bar.append(prev, el('span', `PROTOTYPE ${current}: ${VARIANTS[current]}`), next)
  document.body.append(bar)
  addEventListener('keydown', e => {
    const t = e.target as HTMLElement
    if (t.matches('input, textarea, select, [contenteditable]')) return
    if (e.key === 'ArrowLeft') go(-1)
    if (e.key === 'ArrowRight') go(1)
  })
}

/** Fetches for the selected DZ, refetching when the DZ changes. */
function forecastFor (ctx: Ctx, onLoad: (f: Forecast) => void, onError: (e: unknown) => void): void {
  const load = (): void => { fetchForecast(ctx.selectedDropZone()).then(onLoad, onError) }
  ctx.dropZoneSelect.addEventListener('change', load)
  load()
}

const legBands = (i: PatternInputs): { final: [number, number], base: [number, number], downWind: [number, number] } => ({
  final: [0, i.finalHeight], base: [i.finalHeight, i.baseHeight], downWind: [i.baseHeight, i.downWindHeight]
})

// ── A: keep one wind; a forecast panel fills the existing wind fields ──────────────
function variantA (ctx: Ctx): void {
  const anchor = document.querySelector('label[for="wind-speed"]')!
  const panel = el('div', '', 'border:1px solid #9ec5fe;background:#e7f1ff;border-radius:6px;padding:8px;margin:6px auto;max-width:520px;text-align:center')
  panel.innerHTML = `<b>Forecast</b> <select id="pa-hour"></select>
    <button id="pa-use" class="btn btn-sm btn-primary ms-1">Use forecast wind</button>
    <div id="pa-summary" class="small mt-1">Loading…</div><div class="small">${ATTRIBUTION}</div>`
  anchor.before(panel)
  const hourSel = panel.querySelector<HTMLSelectElement>('#pa-hour')!
  const summary = panel.querySelector<HTMLDivElement>('#pa-summary')!
  let forecast: Forecast | undefined
  const describe = (): void => {
    if (forecast === undefined) return
    const h = forecast.hours[Number(hourSel.value)]!
    const i = ctx.readInputs()
    const ground = windAt(h, 33); const top = windAt(h, i.downWindHeight)
    const avg = windBetween(h, 0, i.downWindHeight)
    summary.innerHTML = `Ground ${fmt(ground)} · ${i.downWindHeight} ft ${fmt(top)}<br>Pattern average: <b>${fmt(avg)}</b>` +
      (Math.abs(top.speed - ground.speed) > 8 ? '<br><span class="text-danger fw-bold">Wind changes a lot with height: one wind can\'t describe this pattern.</span>' : '')
  }
  forecastFor(ctx, f => {
    forecast = f
    hourSel.replaceChildren(...f.hours.map((h, i) => new Option(hourLabel(h.time), String(i))))
    describe()
  }, e => { summary.textContent = `Forecast unavailable: ${String(e)}` })
  hourSel.onchange = describe
  panel.querySelector<HTMLButtonElement>('#pa-use')!.onclick = () => {
    if (forecast === undefined) return
    const avg = windBetween(forecast.hours[Number(hourSel.value)]!, 0, ctx.readInputs().downWindHeight)
    const set = (id: string, v: number): void => {
      const input = document.getElementById(id) as HTMLInputElement
      input.value = v.toFixed(0); input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change'))
    }
    set('wind-speed', avg.speed); set('wind-bearing', avg.from)
  }
}

// ── B: a wind for each leg, in an editable table that replaces the wind fields ─────
function variantB (ctx: Ctx): void {
  for (const id of ['wind-speed', 'wind-bearing']) {
    document.getElementById(id)!.hidden = true
    document.querySelector<HTMLElement>(`label[for="${id}"]`)!.hidden = true
  }
  const legs = ['downWind', 'base', 'final'] as const
  const names = { downWind: 'Downwind', base: 'Base', final: 'Final' }
  const table = el('div', '', 'max-width:560px;margin:6px auto')
  table.innerHTML = `
    <div class="d-flex justify-content-center gap-2 align-items-center mb-1">
      <b>Winds by leg</b> <select id="pb-hour"></select>
      <button id="pb-fill" class="btn btn-sm btn-outline-primary">Fill from forecast</button>
    </div>
    <table class="table table-sm align-middle text-center mb-1">
      <thead><tr><th>Leg</th><th>Heights</th><th>Speed (mph)</th><th>From (°)</th><th>Crab</th></tr></thead>
      <tbody>${legs.map(l => `<tr><td>${names[l]}</td><td id="pb-${l}-h" class="small"></td>
        <td><input id="pb-${l}-s" type="number" style="width:70px"></td>
        <td><input id="pb-${l}-d" type="number" style="width:70px"></td>
        <td id="pb-${l}-c" class="small"></td></tr>`).join('')}</tbody>
    </table>
    <div class="small" id="pb-status">Loading forecast…</div><div class="small">${ATTRIBUTION}</div>`
  document.querySelector('label[for="wind-speed"]')!.before(table)
  const q = <T extends HTMLElement>(id: string): T => table.querySelector<T>(`#${id}`)!
  const hourSel = q<HTMLSelectElement>('pb-hour')
  let forecast: Forecast | undefined
  const fill = (): void => {
    if (forecast === undefined) return
    const h = forecast.hours[Number(hourSel.value)]!
    const bands = legBands(ctx.readInputs())
    for (const l of legs) {
      const w = windBetween(h, ...bands[l])
      q<HTMLInputElement>(`pb-${l}-s`).value = w.speed.toFixed(0)
      q<HTMLInputElement>(`pb-${l}-d`).value = w.from.toFixed(0)
    }
    q('pb-status').textContent = `Filled from the ${hourLabel(h.time)} forecast. Edit any value to override it.`
    ctx.redraw()
  }
  const wind = (l: typeof legs[number]): Wind => ({ speed: parseFloat(q<HTMLInputElement>(`pb-${l}-s`).value), from: parseFloat(q<HTMLInputElement>(`pb-${l}-d`).value) })
  prototypeHooks.compute = landing => {
    const i = ctx.readInputs()
    const bands = legBands(i)
    for (const l of legs) q(`pb-${l}-h`).textContent = `${bands[l][0]}–${bands[l][1]} ft`
    if (legs.some(l => !Number.isFinite(wind(l).speed))) return { ok: false, warning: 'Waiting for winds…' }
    const r = computeLayered(landing, { ...i, final: wind('final'), base: wind('base'), downWind: wind('downWind') })
    for (const l of legs) q(`pb-${l}-c`).textContent = r.result.ok ? `${Math.abs(r.crabs[l]).toFixed(0)}°` : '–'
    return r.result
  }
  table.addEventListener('input', () => ctx.redraw())
  hourSel.onchange = fill
  q<HTMLButtonElement>('pb-fill').onclick = fill
  forecastFor(ctx, f => {
    forecast = f
    hourSel.replaceChildren(...f.hours.map((h, i) => new Option(hourLabel(h.time), String(i))))
    fill()
  }, e => { q('pb-status').textContent = `Forecast unavailable: ${String(e)}. Enter winds by hand.` })
  ctx.redraw()
}

// ── C: forecast drives the pattern from a timeline and wind profile on the map ─────
function variantC (ctx: Ctx): void {
  for (const id of ['wind-speed', 'wind-bearing']) {
    document.getElementById(id)!.hidden = true
    document.querySelector<HTMLElement>(`label[for="${id}"]`)!.hidden = true
  }
  const box = L.DomUtil.create('div')
  box.style.cssText = 'background:rgb(255 255 255 / 92%);border-radius:8px;padding:8px 10px;width:250px;font:13px system-ui;box-shadow:0 2px 8px rgb(0 0 0 / 30%)'
  box.innerHTML = `<div class="d-flex justify-content-between"><b>Forecast</b><span id="pc-time">…</span></div>
    <input id="pc-slider" type="range" min="0" max="11" value="0" style="width:100%;box-shadow:none">
    <svg id="pc-profile" width="230" height="130"></svg>
    <div><label style="display:inline;font-weight:normal"><input id="pc-ghost" type="checkbox" checked style="display:inline"> Show pattern for ground wind only</label></div>
    <div class="small">${ATTRIBUTION}</div>`
  L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box)
  new (L.Control.extend({ onAdd: () => box }))({ position: 'bottomleft' }).addTo(ctx.map)
  const ghost = L.polyline([], { color: 'white', dashArray: '2,6', weight: 2, opacity: 0.8 }).addTo(ctx.map)
  const slider = box.querySelector<HTMLInputElement>('#pc-slider')!
  const svg = box.querySelector<SVGSVGElement>('#pc-profile')!
  let forecast: Forecast | undefined

  const drawProfile = (i: PatternInputs): void => {
    if (forecast === undefined) return
    const h = forecast.hours[Number(slider.value)]!
    const rows = [i.downWindHeight, i.baseHeight, i.finalHeight, 33].map(ft => ({ ft, w: windAt(h, ft) }))
    const max = Math.max(i.canopySpeed, ...rows.map(r => r.w.speed))
    svg.innerHTML = rows.map((r, n) => {
      const y = 14 + n * 30
      const len = 120 * r.w.speed / max
      const over = r.w.speed >= i.canopySpeed
      return `<text x="0" y="${y + 4}" font-size="11">${r.ft === 33 ? 'ground' : r.ft + ' ft'}</text>
        <rect x="52" y="${y - 6}" width="${len}" height="12" fill="${over ? '#dc3545' : '#0d6efd'}" rx="2"/>
        <text x="${56 + len}" y="${y + 4}" font-size="11">${r.w.speed.toFixed(0)}</text>
        <g transform="translate(215 ${y}) rotate(${r.w.from + 180})"><line x1="0" y1="8" x2="0" y2="-8" stroke="#333" stroke-width="2"/><path d="M-4 -3 L0 -9 L4 -3" fill="#333"/></g>`
    }).join('') + `<line x1="${52 + 120 * i.canopySpeed / max}" y1="0" x2="${52 + 120 * i.canopySpeed / max}" y2="124" stroke="#999" stroke-dasharray="3,3"/>
      <text x="${54 + 120 * i.canopySpeed / max}" y="128" font-size="9" fill="#666">canopy</text>`
    box.querySelector('#pc-time')!.textContent = `${h.time.slice(5, 10)} ${hourLabel(h.time)}`
  }

  prototypeHooks.compute = landing => {
    const i = ctx.readInputs()
    if (forecast === undefined) return { ok: false, warning: 'Loading forecast…' }
    const h = forecast.hours[Number(slider.value)]!
    const b = legBands(i)
    drawProfile(i)
    const surface = windAt(h, 33)
    const flat = computePattern(landing, { ...i, windSpeed: surface.speed, windBearing: surface.from })
    ghost.setLatLngs(box.querySelector<HTMLInputElement>('#pc-ghost')!.checked && flat.ok ? flat.points : [])
    return computeLayered(landing, { ...i, final: windBetween(h, ...b.final), base: windBetween(h, ...b.base), downWind: windBetween(h, ...b.downWind) }).result
  }
  slider.oninput = () => ctx.redraw()
  box.querySelector<HTMLInputElement>('#pc-ghost')!.onchange = () => ctx.redraw()
  forecastFor(ctx, f => { forecast = f; slider.max = String(f.hours.length - 1); ctx.redraw() },
    e => { box.querySelector('#pc-time')!.textContent = `unavailable: ${String(e)}` })
  ctx.redraw()
}
