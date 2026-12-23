// PROTOTYPE (throwaway, never merge), for #45: three ways to pick an hour across 48 hours.
import { windAt, type ForecastHour } from '../forecast'

const NAMES = { 1: 'One slider with day marks', 2: 'Day buttons + slider', 3: 'Scrolling hours with wind', 4: 'Slider over the wind' } as const
type Key = keyof typeof NAMES
const raw = Number(new URLSearchParams(location.search).get('variant') ?? 4)
const variant = (raw in NAMES ? raw : 4) as Key
const real = document.getElementById('forecast-hour') as HTMLInputElement
const box = document.createElement('div')
real.after(box)
document.head.insertAdjacentHTML('beforeend', `<style>
  .p-marks { position: relative; height: 18px; font-size: 12px; color: #555; margin: 0 8px }
  .p-marks span { position: absolute; border-left: 2px solid #888; padding-left: 4px; white-space: nowrap }
  .p-days { display: flex; gap: 6px; margin: 4px 0 }
  .p-days button { flex: 1; min-height: 40px; border: 1px solid #ccc; border-radius: 8px; background: #fff; font-size: 15px }
  .p-days button[aria-pressed=true] { background: #0d6efd; color: #fff; border-color: #0d6efd }
  .p-strip { display: flex; gap: 4px; overflow-x: auto; padding: 4px 0 6px; scroll-snap-type: x proximity }
  .p-strip button { flex: 0 0 54px; min-height: 58px; border: 1px solid #ccc; border-radius: 8px; background: #fff; font-size: 12px; line-height: 1.25; scroll-snap-align: center; padding: 2px }
  .p-strip b { display: block; font-size: 14px } .p-strip .strong { background: #f8d7da } .p-strip .calm { background: #d1e7dd }
  .p-strip button[aria-pressed=true] { outline: 3px solid #0d6efd; outline-offset: -2px }
  .p-strip .day { flex: 0 0 auto; align-self: center; font-weight: bold; font-size: 13px; padding: 0 6px }
  .p-four { display: flex; gap: 6px; align-items: center; margin-top: 4px }
  .p-four > button { flex: 0 0 40px; height: 64px; border: 1px solid #ccc; border-radius: 8px; background: #fff; font-size: 22px; line-height: 1 }
  .p-chart { position: relative; flex: 1; height: 64px }
  .p-chart svg { position: absolute; inset: 0; width: 100%; height: 100% }
  .p-chart input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; touch-action: pan-y }
  .p-chart input:focus-visible + .p-cursor { outline: 3px solid #0d6efd }
  .p-cursor { position: absolute; top: -3px; bottom: 11px; width: 10px; margin-left: -5px; border: 3px solid #0d6efd; border-radius: 6px; pointer-events: none; box-sizing: border-box; background: rgb(13 110 253 / 18%) }
  .p-range { width: 100%; height: 32px }
</style>`)

const date = (h: ForecastHour): string => h.time.slice(0, 10)
const hour = (h: ForecastHour): string => h.time.slice(11, 16)
const weekday = (h: ForecastHour): string => new Date(`${h.time}:00`).toLocaleDateString('en-GB', { weekday: 'short' })
const dayName = (hours: ForecastHour[], h: ForecastHour): string => {
  const days = [...new Set(hours.map(date))]
  return ['Today', 'Tomorrow'][days.indexOf(date(h))] ?? weekday(h)
}
function pick (i: number, done = true): void {
  real.value = String(i)
  real.dispatchEvent(new Event('input'))
  if (done) real.dispatchEvent(new Event('change'))
}

function one (hours: ForecastHour[]): void {
  const marks = document.createElement('div'); marks.className = 'p-marks'
  hours.forEach((h, i) => {
    if (i > 0 && hour(h) !== '00:00') return
    const next = hours.findIndex((x, j) => j > i && hour(x) === '00:00')
    if (i === 0 && next > 0 && next < 7) return // no room for "Today" late in the evening
    const s = document.createElement('span'); s.textContent = dayName(hours, h); s.style.left = `${i / (hours.length - 1) * 100}%`; marks.append(s)
  })
  box.replaceChildren(marks)
}

function two (hours: ForecastHour[]): void {
  real.hidden = true
  const days = [...new Set(hours.map(date))]
  const bar = document.createElement('div'); bar.className = 'p-days'
  const range = document.createElement('input'); range.type = 'range'; range.className = 'p-range'
  let start = 0
  const show = (day: string, keep?: string): void => {
    const index = hours.flatMap((h, i) => date(h) === day ? [i] : [])
    start = index[0] ?? 0
    range.min = '0'; range.max = String(index.length - 1)
    // Keep the time of day when switching days; otherwise start at 10:00, or now for today
    const want = index.findIndex(i => hour(hours[i]!) === (keep ?? '10:00'))
    range.value = String(day === days[0] && keep === undefined ? 0 : Math.max(0, want))
    for (const b of bar.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.day === day))
    pick(start + Number(range.value))
  }
  for (const day of days) {
    const first = hours.find(h => date(h) === day)!
    const b = document.createElement('button'); b.dataset.day = day; b.textContent = dayName(hours, first)
    b.onclick = () => { show(day, hour(hours[Number(real.value)]!)) }
    bar.append(b)
  }
  range.oninput = () => { pick(start + Number(range.value), false) }
  range.onchange = () => { pick(start + Number(range.value)) }
  box.replaceChildren(bar, range)
  show(days[0]!)
}

function three (hours: ForecastHour[]): void {
  real.hidden = true
  const canopy = Number((document.getElementById('canopy-speed') as HTMLInputElement).value)
  const strip = document.createElement('div'); strip.className = 'p-strip'
  hours.forEach((h, i) => {
    if (i === 0 || hour(h) === '00:00') { const d = document.createElement('span'); d.className = 'day'; d.textContent = dayName(hours, h); strip.append(d) }
    const ground = windAt(h, 33).speed; const top = windAt(h, 1000).speed
    const b = document.createElement('button')
    b.innerHTML = `<b>${hour(h).slice(0, 2)}h</b>${ground.toFixed(0)}–${top.toFixed(0)}<br>mph`
    b.title = 'Wind at the ground to 1000 ft'
    b.className = top >= canopy ? 'strong' : top < canopy * 0.6 ? 'calm' : ''
    b.onclick = () => { for (const x of strip.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b)); pick(i) }
    b.setAttribute('aria-pressed', String(i === 0))
    strip.append(b)
  })
  const key = document.createElement('p'); key.className = 'panel-note'; key.textContent = 'Wind from the ground to 1000 ft. Red: as fast as your canopy.'
  box.replaceChildren(strip, key)
}

function four (hours: ForecastHour[]): void {
  real.hidden = true
  const canopy = Number((document.getElementById('canopy-speed') as HTMLInputElement).value)
  const n = hours.length; const W = n * 10; const H = 50
  const top = hours.map(h => windAt(h, 1000).speed); const ground = hours.map(h => windAt(h, 33).speed)
  const max = Math.max(canopy * 1.5, ...top); const y = (v: number): number => H - v / max * H
  const bars = hours.map((_, i) => {
    const t = top[i]!; const g = ground[i]!; const red = t >= canopy
    return `<rect x="${i * 10 + 1}" y="${y(t)}" width="8" height="${H - y(t)}" fill="${red ? '#f1a9b0' : '#b9c7d6'}"/><rect x="${i * 10 + 1}" y="${y(g)}" width="8" height="${H - y(g)}" fill="${g >= canopy ? '#b02a37' : red ? '#dc6b77' : '#6c8299'}"/>`
  }).join('')
  const row = document.createElement('div'); row.className = 'p-four'
  row.innerHTML = `<button aria-label="An hour earlier">‹</button><div class="p-chart"><svg viewBox="0 0 ${W} 64" preserveAspectRatio="none" aria-hidden="true">${bars}<path d="M0 ${y(canopy)}H${W}" stroke="#222" stroke-width="1" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/></svg><input type="range" min="0" max="${n - 1}" value="${real.value}" aria-label="Forecast hour"><div class="p-cursor"></div></div><button aria-label="An hour later">›</button>`
  const chart = row.querySelector<HTMLElement>('.p-chart')!
  hours.forEach((h, i) => {
    if (i > 0 && hour(h) !== '00:00') return
    const next = hours.findIndex((x, j) => j > i && hour(x) === '00:00')
    if (i === 0 && next > 0 && next < 9) return
    const s = document.createElement('span'); s.textContent = dayName(hours, h)
    s.style.cssText = `position:absolute;bottom:-4px;left:${i / n * 100}%;font-size:12px;color:#555;border-left:2px solid #888;padding-left:3px;line-height:13px`
    chart.append(s)
  })
  const range = row.querySelector('input')!; const cursor = row.querySelector<HTMLElement>('.p-cursor')!
  const key = document.createElement('p'); key.className = 'panel-note'
  const show = (i: number, done: boolean): void => {
    range.value = String(i); cursor.style.left = `${(i + 0.5) / n * 100}%`
    key.textContent = `${ground[i]!.toFixed(0)} mph at the ground, ${top[i]!.toFixed(0)} at 1000 ft. Dashed line: your canopy, ${canopy} mph.`
    range.setAttribute('aria-valuetext', `${dayName(hours, hours[i]!)} ${hour(hours[i]!)}, ${key.textContent}`)
    pick(i, done)
  }
  range.oninput = () => { show(Number(range.value), false) }
  range.onchange = () => { show(Number(range.value), true) }
  const [back, on] = row.querySelectorAll('button')
  back!.onclick = () => { show(Math.max(0, Number(range.value) - 1), true) }
  on!.onclick = () => { show(Math.min(n - 1, Number(range.value) + 1), true) }
  box.replaceChildren(row, key)
  show(0, true)
}

document.addEventListener('prototype-hours', e => { setTimeout(() => { ({ 1: one, 2: two, 3: three, 4: four })[variant]((e as CustomEvent<ForecastHour[]>).detail) }) })

const go = (n: number): void => { const u = new URL(location.href); u.searchParams.set('variant', String((variant - 1 + n + 4) % 4 + 1)); location.replace(u) }
const bar = document.createElement('div')
bar.style.cssText = 'position:fixed;bottom:92px;left:50%;transform:translateX(-50%);z-index:3000;background:#111;color:#fff;border-radius:999px;padding:4px 8px;display:flex;gap:8px;align-items:center;font:12px system-ui;white-space:nowrap'
const btn = (t: string, n: number): HTMLButtonElement => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'background:none;border:0;color:#fff;font-size:20px;min-width:36px;min-height:36px'; b.onclick = () => { go(n) }; return b }
bar.append(btn('←', -1), `PROTOTYPE ${variant}: ${NAMES[variant]}`, btn('→', 1))
document.body.append(bar)
