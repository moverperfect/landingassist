import { DROP_ZONE_TYPES, type DropZone } from './dropZones'
import { sortByDistance } from './location'
import type { LatLng } from './pattern'

export interface PickerOptions {
  zones: readonly DropZone[]
  /** The value of the drop zone in use, to mark it in the list. */
  current: () => string
  /** Where the user was last located, to sort nearest first; undefined until then. */
  position: () => LatLng | undefined
  onChoose: (value: string) => void
  onLocate: () => Promise<void>
}

function byId<T extends HTMLElement> (id: string): T {
  const element = document.getElementById(id)
  if (element === null) throw new Error(`#${id} is missing from the page`)
  return element as T
}

function row (zone: DropZone, detail: string, current: boolean, choose: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'dz-row'
  button.dataset.value = zone.value
  if (current) button.setAttribute('aria-current', 'true')
  const name = document.createElement('span')
  name.textContent = zone.name
  const small = document.createElement('small')
  small.textContent = detail
  button.append(name, small)
  button.addEventListener('click', choose)
  return button
}

/**
 * The drop-zone sheet: "use my location", a search box, and every drop zone, grouped by type
 * or, once the user has been located, nearest first with distances.
 */
export function createPicker (options: PickerOptions): { open: () => void } {
  const dialog = byId<HTMLDialogElement>('dz-dialog')
  const search = byId<HTMLInputElement>('dz-search')
  const list = byId('dz-list')

  const choose = (value: string): void => {
    dialog.close()
    options.onChoose(value)
  }

  function render (): void {
    const query = search.value.trim().toLowerCase()
    const matching = options.zones.filter(zone => zone.name.toLowerCase().includes(query))
    const position = options.position()
    const current = options.current()
    if (position !== undefined) {
      list.replaceChildren(...sortByDistance(position, matching).map(({ zone, km }) =>
        row(zone, `${km < 10 ? km.toFixed(1) : km.toFixed(0)} km`, zone.value === current, () => choose(zone.value))))
      return
    }
    list.replaceChildren(...DROP_ZONE_TYPES.flatMap(([type, heading]) => {
      const group = matching.filter(zone => zone.type === type)
      if (group.length === 0) return []
      const title = document.createElement('p')
      title.className = 'dz-group'
      title.textContent = heading
      return [title, ...group.map(zone => row(zone, '', zone.value === current, () => choose(zone.value)))]
    }))
  }

  search.addEventListener('input', render)
  byId('dz-close').addEventListener('click', () => dialog.close())
  byId('dz-locate').addEventListener('click', () => {
    dialog.close()
    void options.onLocate()
  })
  // A tap on the backdrop, outside the dialog's box, closes it
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close() })

  return {
    open: () => {
      search.value = ''
      render()
      dialog.showModal()
    }
  }
}
