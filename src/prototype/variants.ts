// PROTOTYPE (throwaway), round 2: phone layouts for "B's per-leg table + C's hour slider".
// Jack picked that combination; these variants only disagree about layout on a phone.
// Switch with ?variant=1|2|3 or the floating bar (← → keys). Never merge this to main.
import L from 'leaflet'
import type { LatLng, PatternInputs } from '../pattern'
import { prototypeHooks } from '../main'
import { fetchForecast, windBetween, windAt, type Forecast, type Wind } from './forecast'
import { computeLayered } from './layered'

interface Ctx {
  map: L.Map
  marker: L.Marker
  redraw: () => void
  readInputs: () => PatternInputs
  selectedDropZone: () => LatLng
  dropZoneSelect: HTMLSelectElement
}

const VARIANTS = { 1: 'Map + bottom sheet', 2: 'Map + tabs', 3: 'Full-screen map, floating controls' } as const
type Key = keyof typeof VARIANTS
const LEGS = ['downWind', 'base', 'final'] as const
type Leg = typeof LEGS[number]
const LEG_NAMES: Record<Leg, string> = { downWind: 'Downwind', base: 'Base', final: 'Final' }
const ATTRIBUTION = '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>'

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => root.querySelector<T>(sel)!
const el = (tag: string, html = '', css = ''): HTMLElement => {
  const e = document.createElement(tag); e.innerHTML = html; if (css !== '') e.style.cssText = css; return e
}
/** A label and its input, moved together. */
const field = (id: string): HTMLElement => {
  const wrap = el('div', '', 'margin:4px 0')
  wrap.append($(`label[for="${id}"]`), $(`#${id}`))
  return wrap
}
const bands = (i: PatternInputs): Record<Leg, [number, number]> =>
  ({ final: [0, i.finalHeight], base: [i.finalHeight, i.baseHeight], downWind: [i.baseHeight, i.downWindHeight] })

export function mount (ctx: Ctx): void {
  const raw = new URLSearchParams(location.search).get('variant') ?? '1'
  const key = (raw in VARIANTS ? Number(raw) : 1) as Key
  injectCss()
  switcher(key)
  const winds = createWinds(ctx)
  ;({ 1: sheet, 2: tabs, 3: floating }[key])(ctx, winds)
  setTimeout(() => ctx.map.invalidateSize(), 50)
}

// ── Shared: forecast state, the hour slider and the per-leg table ──────────────────
interface Winds {
  slider: HTMLElement
  table: HTMLElement
  chips: HTMLElement
  attribution: HTMLElement
  wind: (leg: Leg) => Wind
  setWind: (leg: Leg, w: Wind) => void
}

function createWinds (ctx: Ctx): Winds {
  for (const id of ['wind-speed', 'wind-bearing']) { $(`#${id}`).hidden = true; $(`label[for="${id}"]`).hidden = true }
  let forecast: Forecast | undefined
  const slider = el('div', `<div class="d-flex justify-content-between small"><b>Forecast</b><span class="pw-time">loading…</span></div>
    <input class="pw-hour" type="range" min="0" max="11" value="0" style="width:100%;box-shadow:none;margin:6px 0 2px">
    <div class="pw-profile small text-muted"></div>`)
  const table = el('div', `<table class="table table-sm align-middle text-center mb-0" style="font-size:14px">
    <thead><tr><th>Leg</th><th>mph</th><th>from°</th><th>crab</th></tr></thead>
    <tbody>${LEGS.map(l => `<tr><td class="text-start">${LEG_NAMES[l]}<div class="small text-muted pw-${l}-h"></div></td>
      <td><input class="pw-${l}-s" type="number" inputmode="decimal" style="width:64px;font-size:16px"></td>
      <td><input class="pw-${l}-d" type="number" inputmode="numeric" style="width:64px;font-size:16px"></td>
      <td class="pw-${l}-c small"></td></tr>`).join('')}</tbody></table>`)
  const chips = el('div', '', 'display:flex;gap:6px;justify-content:center')
  const attribution = el('div', ATTRIBUTION, 'font-size:11px;text-align:center')
  const hour = $<HTMLInputElement>('.pw-hour', slider)
  const input = (leg: Leg, part: 's' | 'd'): HTMLInputElement => $<HTMLInputElement>(`.pw-${leg}-${part}`, table)
  const wind = (leg: Leg): Wind => ({ speed: parseFloat(input(leg, 's').value), from: parseFloat(input(leg, 'd').value) })
  const setWind = (leg: Leg, w: Wind): void => { input(leg, 's').value = w.speed.toFixed(0); input(leg, 'd').value = w.from.toFixed(0) }

  const fill = (): void => {
    if (forecast === undefined) return
    const h = forecast.hours[Number(hour.value)]!
    const b = bands(ctx.readInputs())
    for (const l of LEGS) setWind(l, windBetween(h, ...b[l]))
    $('.pw-time', slider).textContent = `${h.time.slice(5, 10)} ${h.time.slice(11, 16)}`
    const ground = windAt(h, 33)
    $('.pw-profile', slider).textContent = `Ground ${ground.speed.toFixed(0)} mph · edit any leg to override`
    ctx.redraw()
  }
  prototypeHooks.compute = landing => {
    const i = ctx.readInputs()
    const b = bands(i)
    for (const l of LEGS) $(`.pw-${l}-h`, table).textContent = `${b[l][0]}–${b[l][1]} ft`
    if (LEGS.some(l => !Number.isFinite(wind(l).speed))) return { ok: false, warning: 'Loading forecast…' }
    const r = computeLayered(landing, { ...i, final: wind('final'), base: wind('base'), downWind: wind('downWind') })
    for (const l of LEGS) $(`.pw-${l}-c`, table).textContent = r.result.ok ? `${Math.abs(r.crabs[l]).toFixed(0)}°` : '–'
    chips.innerHTML = LEGS.map(l => {
      const w = wind(l); const over = w.speed >= i.canopySpeed
      return `<button class="btn btn-sm ${over ? 'btn-danger' : 'btn-light'} pw-chip" data-leg="${l}" style="border-radius:999px;box-shadow:0 1px 4px rgb(0 0 0 / 30%)">
        <b>${LEG_NAMES[l].slice(0, l === 'downWind' ? 2 : 4).replace('Do', 'DW')}</b> ${w.speed.toFixed(0)}<small>mph</small> ${w.from.toFixed(0)}°</button>`
    }).join('')
    return r.result
  }
  table.addEventListener('input', () => ctx.redraw())
  hour.addEventListener('input', fill)
  const load = (): void => {
    fetchForecast(ctx.selectedDropZone()).then(f => { forecast = f; hour.max = String(f.hours.length - 1); fill() },
      e => { $('.pw-time', slider).textContent = `unavailable (${String(e)}): enter winds by hand` })
  }
  ctx.dropZoneSelect.addEventListener('change', load)
  load()
  return { slider, table, chips, attribution, wind, setWind }
}

// ── 1: map fills the screen; a bottom sheet holds slider, table and settings ────────
function sheet (_ctx: Ctx, w: Winds): void {
  document.body.classList.add('proto-fullmap')
  const sheetEl = el('div', '', 'position:fixed;left:0;right:0;bottom:0;z-index:1000;background:#fff;border-radius:16px 16px 0 0;box-shadow:0 -4px 16px rgb(0 0 0 / 25%);max-height:75vh;overflow:auto;padding:6px 14px 70px;transition:max-height .2s')
  const handle = el('button', '<div style="width:44px;height:5px;border-radius:3px;background:#bbb;margin:0 auto"></div>', 'display:block;width:100%;border:0;background:none;padding:6px 0 10px')
  const more = el('div')
  more.append(w.table, $('#crab-angle-p'), field('location-dropdown'), field('right-hand-pattern'), field('straight-flight'),
    ...['downwind-height', 'base-height', 'final-height', 'canopy-speed', 'glide-ratio'].map(field), $('.alert-warning'), w.attribution)
  sheetEl.append(handle, w.slider, more)
  document.body.append(sheetEl)
  let open = false
  const set = (o: boolean): void => { open = o; more.hidden = !o; sheetEl.style.maxHeight = o ? '75vh' : '120px' }
  handle.onclick = () => set(!open)
  set(false)
}

// ── 2: map on top, tabs below for Winds / Pattern / Canopy ─────────────────────────
function tabs (_ctx: Ctx, w: Winds): void {
  document.body.classList.add('proto-tabs')
  const panel = el('div', '', 'padding:8px 12px 70px')
  const names = ['Winds', 'Pattern', 'Canopy'] as const
  const bar = el('div', names.map((n, i) => `<button class="btn btn-sm ${i === 0 ? 'btn-primary' : 'btn-outline-primary'}" data-tab="${n}" style="flex:1">${n}</button>`).join(''), 'display:flex;gap:6px;margin-bottom:8px')
  const pages: Record<typeof names[number], HTMLElement> = {
    Winds: el('div'),
    Pattern: el('div'),
    Canopy: el('div')
  }
  pages.Winds.append(w.slider, w.table, w.attribution)
  pages.Pattern.append(field('location-dropdown'), field('right-hand-pattern'), field('straight-flight'), $('#crab-angle-p'), $('.alert-warning'))
  pages.Canopy.append(...['canopy-speed', 'glide-ratio', 'downwind-height', 'base-height', 'final-height'].map(field))
  panel.append(bar, ...Object.values(pages))
  const show = (n: string): void => {
    for (const [k, p] of Object.entries(pages)) p.hidden = k !== n
    bar.querySelectorAll('button').forEach(b => { b.className = `btn btn-sm ${b.dataset.tab === n ? 'btn-primary' : 'btn-outline-primary'}` })
  }
  bar.onclick = e => { const t = (e.target as HTMLElement).closest('button'); if (t !== null) show(t.dataset.tab!) }
  show('Winds')
  // Hide what's left (the unused single-wind fields stay in the page, hidden)
  const settings = $('#settings')
  for (const c of settings.children) (c as HTMLElement).hidden = true
  settings.prepend(panel)
}

// ── 3: full-screen map; DZ + slider float on top, leg chips at the bottom, gear for the rest ──
function floating (_ctx: Ctx, w: Winds): void {
  document.body.classList.add('proto-fullmap')
  const top = el('div', '', 'position:fixed;top:8px;left:8px;right:8px;z-index:1000;background:rgb(255 255 255 / 94%);border-radius:12px;padding:6px 10px;box-shadow:0 2px 10px rgb(0 0 0 / 30%)')
  const row = el('div', '', 'display:flex;gap:8px;align-items:center')
  const gear = el('button', '⚙︎', 'border:0;background:none;font-size:22px;line-height:1')
  const dz = $<HTMLSelectElement>('#location-dropdown'); dz.style.cssText = 'margin:0;flex:1;font-size:16px'
  row.append(dz, gear)
  top.append(row, w.slider)
  const bottom = el('div', '', 'position:fixed;left:8px;right:8px;bottom:64px;z-index:1000')
  bottom.append(w.chips)
  const edit = el('div', '', 'position:fixed;left:8px;right:8px;bottom:110px;z-index:1001;background:#fff;border-radius:12px;padding:10px;box-shadow:0 2px 12px rgb(0 0 0 / 35%)')
  edit.hidden = true
  w.chips.addEventListener('click', e => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('.pw-chip'); if (chip === null) return
    edit.hidden = false
    edit.replaceChildren(w.table, el('button', 'Done', ''))
    edit.lastElementChild!.className = 'btn btn-primary btn-sm w-100 mt-2'
    ;(edit.lastElementChild as HTMLElement).onclick = () => { edit.hidden = true }
    $<HTMLInputElement>(`.pw-${chip.dataset.leg!}-s`, w.table).focus()
  })
  const modal = el('div', '', 'position:fixed;inset:0;z-index:1002;background:#fff;overflow:auto;padding:16px 16px 80px')
  modal.hidden = true
  const close = el('button', 'Close', ''); close.className = 'btn btn-primary w-100 mb-2'
  close.onclick = () => { modal.hidden = true }
  modal.append(close, field('right-hand-pattern'), field('straight-flight'), $('#crab-angle-p'),
    ...['canopy-speed', 'glide-ratio', 'downwind-height', 'base-height', 'final-height'].map(field), $('.alert-warning'), w.attribution)
  gear.onclick = () => { modal.hidden = false }
  document.body.append(top, bottom, edit, modal)
}

// ── Layout CSS and the switcher ────────────────────────────────────────────────────
function injectCss (): void {
  document.head.append(el('style', `
    body.proto-fullmap #settings { display: none }
    body.proto-fullmap .container, body.proto-fullmap .int-container { padding: 0; border: 0; height: 100dvh; max-width: none }
    body.proto-fullmap #map { position: fixed; inset: 0; height: 100dvh; border-radius: 0; border: 0 }
    body.proto-tabs .container { padding: 0; max-width: none; border: 0 }
    body.proto-tabs .int-container { padding: 0; height: 100dvh; justify-content: flex-start }
    body.proto-tabs #map { order: -1; height: 48dvh; flex: none; border-radius: 0 }
    body.proto-tabs #settings { height: auto; flex: 1; width: 100%; overflow: auto }
    .pw-hour { height: 28px }
    input[type=number] { font-size: 16px }
  `))
}

function switcher (current: Key): void {
  const keys = Object.keys(VARIANTS).map(Number) as Key[]
  const go = (step: number): void => {
    const next = keys[(keys.indexOf(current) + step + keys.length) % keys.length]!
    const url = new URL(location.href); url.searchParams.set('variant', String(next)); location.replace(url)
  }
  const bar = el('div', '', 'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:3000;background:#111;color:#fff;border-radius:999px;padding:4px 8px;display:flex;gap:8px;align-items:center;box-shadow:0 4px 14px rgb(0 0 0 / 40%);font:13px system-ui;white-space:nowrap')
  const prev = el('button', '←', 'background:none;border:0;color:#fff;font-size:18px')
  const next = el('button', '→', 'background:none;border:0;color:#fff;font-size:18px')
  prev.onclick = () => go(-1); next.onclick = () => go(1)
  bar.append(prev, el('span', `PROTOTYPE ${current}: ${VARIANTS[current]}`), next)
  document.body.append(bar)
  addEventListener('keydown', e => {
    if ((e.target as HTMLElement).matches('input, textarea, select, [contenteditable]')) return
    if (e.key === 'ArrowLeft') go(-1)
    if (e.key === 'ArrowRight') go(1)
  })
}
