// PROTOTYPE (throwaway, never merge): three ways to choose a drop zone, with "use my location".
// Switch with ?variant=1|2|3 or the floating bar (← → keys).
import L from 'leaflet'
import { dropZones } from '../main'
import { BingAerialLayer } from '../map'
import type { LatLng } from '../pattern'

interface Ctx { dropZoneSelect: HTMLSelectElement, moveTo: (to: LatLng) => void }

const VARIANTS = { 1: 'Grouped list + 📍 button', 2: 'Search sheet, nearest first', 3: 'Pick on a map' } as const
type Key = keyof typeof VARIANTS
const GROUPS: Array<[string, string]> = [['civilian', 'Drop zones'], ['tandem-only', 'Tandem centres'], ['military', 'Military']]
const NEAR_KM = 5

const el = (tag: string, html = '', css = ''): HTMLElement => {
  const e = document.createElement(tag); e.innerHTML = html; if (css !== '') e.style.cssText = css; return e
}

function km (a: LatLng, b: LatLng): number {
  const r = 6371
  const dLat = (b.lat - a.lat) * Math.PI / 180
  const dLng = (b.lng - a.lng) * Math.PI / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return 2 * r * Math.asin(Math.sqrt(h))
}

// Browsers only share location over HTTPS or localhost; the prototype runs over plain HTTP on the
// LAN, so the bar offers pretend positions too.
const PRETEND: Record<string, LatLng | null> = {
  'Real location': null,
  'Standing at Langar': { lat: 52.8904, lng: -0.9055 },
  '2 km from Sibson': { lat: 52.574, lng: -0.388 },
  'Peak District (no DZ near)': { lat: 53.36, lng: -1.81 }
}
let pretend = 'Real location'
let lastPosition: LatLng | undefined

async function myPosition (): Promise<LatLng> {
  const fake = PRETEND[pretend]
  if (fake !== null && fake !== undefined) return fake
  if (!window.isSecureContext || !('geolocation' in navigator)) {
    throw new Error('Location only works over HTTPS: pick a pretend position in the bar at the bottom.')
  }
  return await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => reject(new Error(e.code === e.PERMISSION_DENIED ? 'Location permission was denied.' : 'Your location isn\'t available right now.')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 })
  })
}

function toast (text: string): void {
  const t = el('div', '', 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:4000;background:#111;color:#fff;padding:10px 14px;border-radius:10px;max-width:80vw;text-align:center')
  t.textContent = text
  document.body.append(t)
  setTimeout(() => t.remove(), 3000)
}

function choose (ctx: Ctx, value: string): void {
  ctx.dropZoneSelect.value = value
  ctx.dropZoneSelect.dispatchEvent(new Event('change'))
}

/** Nearest drop zone within NEAR_KM, else plan at the position as "My location". */
async function useMyLocation (ctx: Ctx): Promise<void> {
  try {
    const here = await myPosition()
    lastPosition = here
    const listed = dropZones.filter(dz => dz.value !== 'here')
    const nearest = listed.map(dz => ({ dz, km: km(here, dz.coordinates) })).sort((a, b) => a.km - b.km)[0]
    if (nearest !== undefined && nearest.km <= NEAR_KM) {
      choose(ctx, nearest.dz.value)
      toast(`Nearest drop zone: ${nearest.dz.name} (${nearest.km.toFixed(1)} km)`)
      return
    }
    const existing = dropZones.find(dz => dz.value === 'here')
    if (existing !== undefined) existing.coordinates = here
    else dropZones.push({ name: '📍 My location', value: 'here', coordinates: here })
    if (ctx.dropZoneSelect.querySelector('option[value="here"]') === null) ctx.dropZoneSelect.add(new Option('📍 My location', 'here'))
    choose(ctx, 'here')
    toast(`No drop zone within ${NEAR_KM} km${nearest === undefined ? '' : ` (nearest: ${nearest.dz.name}, ${nearest.km.toFixed(0)} km)`}: planning at your location.`)
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error))
  }
}

export function mount (ctx: Ctx): void {
  const raw = new URLSearchParams(location.search).get('variant') ?? '1'
  const key = (raw in VARIANTS ? Number(raw) : 1) as Key
  switcher(key)
  ;({ 1: grouped, 2: sheet, 3: mapPicker }[key])(ctx)
}

// ── 1: the native list, grouped, with a 📍 button beside it ───────────────────────
function grouped (ctx: Ctx): void {
  const select = ctx.dropZoneSelect
  const value = select.value
  select.replaceChildren(...GROUPS.map(([type, label]) => {
    const group = document.createElement('optgroup')
    group.label = label
    for (const dz of dropZones.filter(z => z.type === type)) group.append(new Option(dz.name, dz.value))
    return group
  }))
  select.value = value
  const locate = el('button', '📍', 'min-width:44px;min-height:44px;border:0;background:none;font-size:22px')
  locate.setAttribute('aria-label', 'Use my location')
  locate.onclick = () => { void useMyLocation(ctx) }
  select.after(locate)
}

// ── 2: a button opens a searchable sheet; nearest first once your location is known ─
function sheet (ctx: Ctx): void {
  const select = ctx.dropZoneSelect
  select.style.display = 'none'
  const open = el('button', '', 'flex:1;min-height:44px;font-size:16px;text-align:left;border:1px solid #ccc;border-radius:8px;background:#fff;padding:0 10px')
  const label = (): void => { open.textContent = `${select.selectedOptions[0]?.text ?? 'Choose a drop zone'} ▾` }
  label()
  select.addEventListener('change', label)
  select.after(open)
  const dialog = document.createElement('dialog')
  dialog.style.cssText = 'width:min(480px,calc(100vw - 16px));height:calc(100dvh - 32px);padding:12px;border:0;border-radius:12px'
  const locate = el('button', '📍 Use my location', 'width:100%;min-height:44px;font-size:16px;margin-bottom:8px')
  locate.className = 'btn btn-primary'
  const search = document.createElement('input')
  search.placeholder = 'Search drop zones'
  search.style.cssText = 'width:100%;min-height:40px;font-size:16px;margin-bottom:8px;padding:0 8px;border:1px solid #ccc;border-radius:6px'
  const list = el('div', '', 'overflow:auto;height:calc(100% - 150px)')
  const close = el('button', 'Close', 'width:100%;min-height:44px;margin-top:8px')
  close.className = 'btn btn-outline-secondary'
  dialog.append(locate, search, list, close)
  document.body.append(dialog)
  const render = (): void => {
    const q = search.value.toLowerCase()
    const rows = dropZones.filter(dz => dz.value !== 'here' && dz.name.toLowerCase().includes(q))
      .map(dz => ({ dz, km: lastPosition === undefined ? undefined : km(lastPosition, dz.coordinates) }))
    if (lastPosition !== undefined) rows.sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
    list.replaceChildren(...(lastPosition !== undefined
      ? [rows]
      : GROUPS.map(([type]) => rows.filter(r => r.dz.type === type))).flatMap((group, gi) => {
      const items: HTMLElement[] = []
      if (lastPosition === undefined && group.length > 0) items.push(el('div', `<b>${GROUPS[gi]?.[1] ?? ''}</b>`, 'padding:8px 4px 2px;color:#555;font-size:13px'))
      for (const { dz, km: d } of group) {
        const row = el('button', '', 'display:flex;justify-content:space-between;width:100%;min-height:44px;border:0;border-bottom:1px solid #eee;background:none;font-size:16px;text-align:left')
        row.append(el('span', dz.name), el('span', d === undefined ? dz.type ?? '' : `${d.toFixed(0)} km`, 'color:#666;font-size:13px'))
        row.onclick = () => { choose(ctx, dz.value); dialog.close() }
        items.push(row)
      }
      return items
    }))
  }
  search.oninput = render
  locate.onclick = () => { void useMyLocation(ctx).then(() => { render(); dialog.close() }) }
  close.onclick = () => dialog.close()
  open.onclick = () => { render(); dialog.showModal() }
}

// ── 3: a button opens a map of every drop zone; tap a pin to choose ──────────────
function mapPicker (ctx: Ctx): void {
  const select = ctx.dropZoneSelect
  select.style.display = 'none'
  const open = el('button', '', 'flex:1;min-height:44px;font-size:16px;text-align:left;border:1px solid #ccc;border-radius:8px;background:#fff;padding:0 10px')
  const label = (): void => { open.textContent = `🗺 ${select.selectedOptions[0]?.text ?? 'Choose a drop zone'}` }
  label()
  select.addEventListener('change', label)
  select.after(open)
  const dialog = document.createElement('dialog')
  dialog.style.cssText = 'width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;padding:0;border:0'
  const mapDiv = el('div', '', 'position:absolute;inset:0')
  const top = el('div', '', 'position:absolute;top:8px;left:8px;right:8px;z-index:1000;display:flex;gap:8px')
  const locate = el('button', '📍 Use my location', 'flex:1;min-height:44px;font-size:16px')
  locate.className = 'btn btn-primary'
  const close = el('button', 'Close', 'min-height:44px')
  close.className = 'btn btn-light'
  top.append(locate, close)
  dialog.append(mapDiv, top)
  document.body.append(dialog)
  let picker: L.Map | undefined
  const colours: Record<string, string> = { civilian: '#0d6efd', 'tandem-only': '#fd7e14', military: '#198754' }
  open.onclick = () => {
    dialog.showModal()
    if (picker === undefined) {
      picker = L.map(mapDiv, { zoomControl: false }).setView([54.5, -2.5], 5)
      new BingAerialLayer('', { attribution: '&copy; Bing Maps' }).addTo(picker)
      for (const dz of dropZones.filter(z => z.value !== 'here')) {
        L.circleMarker(dz.coordinates, { radius: 9, color: '#fff', weight: 2, fillColor: colours[dz.type ?? ''] ?? '#666', fillOpacity: 1 })
          .addTo(picker)
          .bindTooltip(dz.name, { permanent: false, direction: 'top' })
          .on('click', () => { choose(ctx, dz.value); dialog.close() })
      }
    }
    setTimeout(() => picker?.invalidateSize(), 50)
  }
  locate.onclick = () => { void useMyLocation(ctx).then(() => dialog.close()) }
  close.onclick = () => dialog.close()
}

// ── Switcher bar, with pretend positions for trying "use my location" over HTTP ────
function switcher (current: Key): void {
  const keys = Object.keys(VARIANTS).map(Number) as Key[]
  const go = (step: number): void => {
    const next = keys[(keys.indexOf(current) + step + keys.length) % keys.length] ?? 1
    const url = new URL(location.href); url.searchParams.set('variant', String(next)); location.replace(url)
  }
  const bar = el('div', '', 'position:fixed;bottom:4px;left:50%;transform:translateX(-50%);z-index:3000;background:#111;color:#fff;border-radius:999px;padding:4px 8px;display:flex;gap:6px;align-items:center;box-shadow:0 4px 14px rgb(0 0 0 / 40%);font:12px system-ui;white-space:nowrap')
  const prev = el('button', '←', 'background:none;border:0;color:#fff;font-size:18px')
  const next = el('button', '→', 'background:none;border:0;color:#fff;font-size:18px')
  prev.onclick = () => go(-1); next.onclick = () => go(1)
  const fake = document.createElement('select')
  fake.style.cssText = 'font-size:12px;max-width:120px'
  for (const name of Object.keys(PRETEND)) fake.add(new Option(name, name))
  fake.value = pretend = window.isSecureContext ? 'Real location' : '2 km from Sibson'
  fake.onchange = () => { pretend = fake.value }
  bar.append(prev, el('span', `PROTOTYPE ${current}: ${VARIANTS[current]}`), next, fake)
  document.body.append(bar)
  addEventListener('keydown', e => {
    if ((e.target as HTMLElement).matches('input, textarea, select, [contenteditable]')) return
    if (e.key === 'ArrowLeft') go(-1)
    if (e.key === 'ArrowRight') go(1)
  })
}
