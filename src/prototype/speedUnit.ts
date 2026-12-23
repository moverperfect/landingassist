// PROTOTYPE for #43 (throwaway, never merge).
// Question: where does the speed-unit control live, and what does it look like?
// Four versions on the real page, switchable with ?variant=A|B|C|D and the black bar.
import { currentUnit, onUnit, setUnit, UNITS, type Unit } from './unit'

const NAMES = { A: 'Dropdown in Settings', B: 'Buttons in Settings', C: 'Beside the numbers', D: 'On the main panel' }
type Variant = keyof typeof NAMES
const ORDER = Object.keys(NAMES) as Variant[]
const asked = new URL(location.href).searchParams.get('variant')?.toUpperCase() as Variant
let variant: Variant = ORDER.includes(asked) ? asked : 'A'

const get = (selector: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(selector)
  if (element === null) throw new Error(`${selector} is missing`)
  return element
}
const style = document.createElement('style')
style.textContent = `
.p-select { min-height: 40px; font-size: 16px; border: 1px solid #ccc; border-radius: 6px; background: #fff; padding: 0 6px; }
.settings-grid > .p-select { width: 100%; }
.p-wide { grid-column: 1 / -1; }
.p-seg { display: flex; margin: 4px 0 0; padding: 0; border: 1px solid #0d6efd; border-radius: 8px; overflow: hidden; }
.p-seg button { flex: 1; min-height: 44px; border: 0; background: #fff; color: #0d6efd; font-size: 16px; }
.p-seg button + button { border-left: 1px solid #0d6efd; }
.p-seg button[aria-pressed=true] { background: #0d6efd; color: #fff; font-weight: bold; }
.p-beside { min-height: 40px; border: 0; border-bottom: 2px dotted #0d6efd; background: none; color: #0d6efd; font-size: 16px; font-weight: bold; }
.p-line { display: flex; gap: 8px; align-items: center; margin-top: 2px; }
.p-line .panel-note { flex: 1; margin: 0; }
#p-bar { position: fixed; bottom: 92px; left: 50%; transform: translateX(-50%); z-index: 3000; display: flex; align-items: center; background: #111; color: #fff; border-radius: 999px; padding: 2px 6px; font: 13px system-ui; white-space: nowrap; box-shadow: 0 2px 8px rgb(0 0 0 / 50%); }
dialog #p-bar { position: sticky; top: 0; bottom: auto; left: auto; transform: none; width: fit-content; margin: 0 auto 8px; }
#p-bar button { min-width: 44px; min-height: 40px; border: 0; background: none; color: #fff; font-size: 20px; }`
document.head.append(style)

function select (className: string): HTMLSelectElement {
  const element = document.createElement('select')
  element.className = className
  element.setAttribute('aria-label', 'Speed unit')
  element.append(...UNITS.map(unit => new Option(unit, unit)))
  element.value = currentUnit()
  element.addEventListener('change', () => { setUnit(element.value as Unit) })
  onUnit(() => { element.value = currentUnit() })
  return element
}

const canopyLabel = get('label[for="canopy-speed"]')
const windsHead = get('#winds-unit-head')
const hourWind = get('#hour-wind')
const plainLabel = canopyLabel.innerHTML
const plainHead = windsHead.innerHTML

/** Puts the page back as it is today; each version then adds its own control. */
function reset (): void {
  document.querySelectorAll('.p-control').forEach(element => { element.remove() })
  const line = document.querySelector('.p-line')
  if (line !== null) line.replaceWith(hourWind)
  canopyLabel.innerHTML = plainLabel
  windsHead.innerHTML = plainHead
}

const versions: Record<Variant, () => void> = {
  A: () => {
    const label = document.createElement('label')
    label.className = 'p-control'
    label.textContent = 'Speed unit'
    const control = select('p-select p-control')
    control.id = 'p-unit'
    label.htmlFor = 'p-unit'
    canopyLabel.before(label, control)
  },
  B: () => {
    const box = document.createElement('div')
    box.className = 'p-wide p-control'
    box.textContent = 'Speed unit'
    const row = document.createElement('div')
    row.className = 'p-seg'
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', 'Speed unit')
    const press = (): void => { for (const button of row.children) button.setAttribute('aria-pressed', String(button.textContent === currentUnit())) }
    row.append(...UNITS.map(unit => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = unit
      button.addEventListener('click', () => { setUnit(unit) })
      return button
    }))
    press()
    onUnit(press)
    box.append(row)
    canopyLabel.before(box)
  },
  C: () => {
    canopyLabel.replaceChildren('Canopy speed ')
    // Outside the label, so a tap on it doesn't jump to the number
    const cell = document.createElement('span')
    cell.className = 'p-control'
    canopyLabel.before(cell)
    cell.append(canopyLabel.cloneNode(true), select('p-beside'))
    canopyLabel.hidden = true
    windsHead.replaceChildren(select('p-beside'))
  },
  D: () => {
    const line = document.createElement('div')
    line.className = 'p-line'
    hourWind.replaceWith(line)
    line.append(hourWind, select('p-select'))
  }
}

const bar = document.createElement('div')
bar.id = 'p-bar'
const name = document.createElement('span')
function show (next: Variant): void {
  variant = next
  reset()
  canopyLabel.hidden = false
  versions[variant]()
  setUnit(currentUnit())
  name.textContent = `${variant}: ${NAMES[variant]}`
  const url = new URL(location.href)
  url.searchParams.set('variant', variant)
  history.replaceState(null, '', url)
}
const step = (by: number): void => { show(ORDER[(ORDER.indexOf(variant) + by + ORDER.length) % ORDER.length] ?? 'A') }
const arrow = (text: string, by: number, label: string): HTMLButtonElement => {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = text
  button.setAttribute('aria-label', label)
  button.addEventListener('click', () => { step(by) })
  return button
}
bar.append(arrow('←', -1, 'Previous version'), name, arrow('→', 1, 'Next version'))
document.body.append(bar)
document.addEventListener('keydown', event => {
  if (event.target instanceof Element && event.target.matches('input, select, textarea')) return
  if (event.key === 'ArrowLeft') step(-1)
  if (event.key === 'ArrowRight') step(1)
})
// An open dialog covers everything else, so the bar moves into it to stay usable
for (const dialog of document.querySelectorAll('dialog')) {
  new MutationObserver(() => { (dialog.open ? dialog : document.body).prepend(bar) }).observe(dialog, { attributeFilter: ['open'] })
}
show(variant)
