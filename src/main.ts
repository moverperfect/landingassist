import 'bootstrap/dist/css/bootstrap.min.css'
import 'leaflet/dist/leaflet.css'
import './style.css'
import L from 'leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { computePattern, type LatLng, type PatternInputs, type PatternResult } from './pattern'

interface DropZone { name: string, value: string, coordinates: LatLng }

const dropZones: [DropZone, ...DropZone[]] = [
  { name: 'Langar', value: 'langar', coordinates: { lat: 52.8906, lng: -0.905659 } },
  { name: 'Hinton', value: 'hinton', coordinates: { lat: 52.028190850099, lng: -1.206420618686608 } }
]

// Kept across visits; everything else lasts only for the browser session
const rememberedInputs = ['downwind-height', 'base-height', 'final-height', 'canopy-speed', 'glide-ratio', 'location-dropdown']

function byId<T extends HTMLElement> (id: string): T {
  const element = document.getElementById(id)
  if (element === null) throw new Error(`#${id} is missing from the page`)
  return element as T
}

const isCheckbox = (field: HTMLInputElement | HTMLSelectElement): field is HTMLInputElement & { type: 'checkbox' } =>
  field instanceof HTMLInputElement && field.type === 'checkbox'

const dropZoneSelect = byId<HTMLSelectElement>('location-dropdown')
for (const dz of dropZones) dropZoneSelect.add(new Option(dz.name, dz.value))

const formFields = document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')
for (const field of formFields) {
  const storage = (): Storage => (rememberedInputs.includes(field.id) ? localStorage : sessionStorage)
  // Storage can throw (blocked site data); the page must still work without it
  try {
    const saved = storage().getItem(field.id)
    if (saved !== null && saved !== '') {
      if (isCheckbox(field)) field.checked = saved === 'true'
      else field.value = saved
    }
  } catch {}
  field.addEventListener('change', () => {
    try {
      storage().setItem(field.id, isCheckbox(field) ? String(field.checked) : field.value)
    } catch {}
  })
}

// A saved drop zone that has since been removed falls back to the first one
if (dropZoneSelect.selectedIndex < 0) dropZoneSelect.selectedIndex = 0

function selectedDropZone (): LatLng {
  return (dropZones.find(dz => dz.value === dropZoneSelect.value) ?? dropZones[0]).coordinates
}

/** Bing Maps aerial tiles, addressed by quadkey and spread over five servers. */
class BingAerialLayer extends L.TileLayer {
  getTileUrl (coords: L.Coords): string {
    // Annotated so linters without Leaflet's types installed still see numbers
    const { x, y, z }: { x: number, y: number, z: number } = coords
    let quadKey = ''
    for (let i = z; i > 0; i--) {
      const mask = 1 << (i - 1)
      const digit = ((x & mask) !== 0 ? 1 : 0) + ((y & mask) !== 0 ? 2 : 0)
      quadKey += String(digit)
    }
    const server = Math.abs(x + y) % 5
    return `https://t${String(server)}.tiles.virtualearth.net/tiles/a${quadKey}.jpeg?g=1398`
  }
}

// Bundlers break Leaflet's own lookup of its marker images: give it the bundled URLs,
// and an empty folder so it doesn't guess one from the CSS and prefix them with it
L.Icon.Default.imagePath = ''
L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow })

const map = L.map(byId('map'), {
  layers: [
    new BingAerialLayer('', {
      attribution: '&copy; <a href="https://bing.com/maps">Bing Maps</a>'
    })
  ],
  center: selectedDropZone(),
  zoom: 16
})
const landingPattern = L.polyline([], { color: 'yellow' }).addTo(map)
const crabLine = L.polyline([], { color: 'yellow', dashArray: '5,10' }).addTo(map)
const marker = L.marker(selectedDropZone()).addTo(map)

// Shown on the map, in place of the pattern, when the inputs can't make one
// (below the zoom buttons, so it never covers them).
const patternWarning = L.DomUtil.create('p', 'alert alert-danger fw-bold')
patternWarning.id = 'pattern-warning'
patternWarning.setAttribute('role', 'alert')
patternWarning.hidden = true
L.DomEvent.disableClickPropagation(patternWarning)
L.DomEvent.disableScrollPropagation(patternWarning)
const WarningControl = L.Control.extend({ onAdd: () => patternWarning })
new WarningControl({ position: 'topleft' }).addTo(map)

const numberValue = (id: string): number => parseFloat(byId<HTMLInputElement>(id).value)
const checked = (id: string): boolean => byId<HTMLInputElement>(id).checked

function readInputs (): PatternInputs {
  return {
    windSpeed: numberValue('wind-speed'),
    windBearing: numberValue('wind-bearing'),
    canopySpeed: numberValue('canopy-speed'),
    glideRatio: numberValue('glide-ratio'),
    downWindHeight: numberValue('downwind-height'),
    baseHeight: numberValue('base-height'),
    finalHeight: numberValue('final-height'),
    rightHandPattern: checked('right-hand-pattern'),
    straightFlight: checked('straight-flight')
  }
}

// PROTOTYPE hook: a variant can supply the pattern from forecast winds
export const prototypeHooks: { compute?: (landing: LatLng) => PatternResult } = {}

function updateLandingPattern (): void {
  const result = prototypeHooks.compute?.(marker.getLatLng()) ?? computePattern(marker.getLatLng(), readInputs())
  patternWarning.textContent = result.ok ? '' : result.warning
  patternWarning.hidden = result.ok
  byId('crab-angle-p').hidden = !result.ok
  landingPattern.setLatLngs(result.ok ? result.points : [])
  crabLine.setLatLngs(result.ok ? result.crabLine : [])
  if (result.ok) byId('crab-angle').textContent = result.crabAngle.toFixed(2)
}

map.on('click', (e: L.LeafletMouseEvent) => {
  marker.setLatLng(e.latlng)
  updateLandingPattern()
})

dropZoneSelect.addEventListener('change', () => {
  map.panTo(selectedDropZone())
  marker.setLatLng(selectedDropZone())
  updateLandingPattern()
})

for (const field of formFields) {
  if (field !== dropZoneSelect) field.addEventListener('input', updateLandingPattern)
}

// Scroll the opened options into view within the settings panel
const options = byId<HTMLDetailsElement>('options')
options.addEventListener('toggle', () => {
  if (options.open) byId('settings').scrollTop = options.offsetTop - 25
})

updateLandingPattern()

// PROTOTYPE: forecast-wind variants, switched with ?variant=A|B|C
void import('./prototype/variants').then(m => {
  m.mount({ map, marker, redraw: updateLandingPattern, readInputs, selectedDropZone, dropZoneSelect })
})
