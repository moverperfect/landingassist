// PROTOTYPE (throwaway, never merge), for #40: the same drop zone from each imagery source, moving together.
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { DROP_ZONES } from '../dropZones'
import { BingAerialLayer } from '../map'
import { computePattern } from '../pattern'

const env = import.meta.env as Record<string, string | undefined>
const esri = env.VITE_ESRI_KEY; const maptiler = env.VITE_MAPTILER_KEY; const mapbox = env.VITE_MAPBOX_TOKEN
interface Source { name: string, note: string, layer: L.TileLayer | null }
const opts = (attribution: string, native = 19): L.TileLayerOptions => ({ attribution, maxNativeZoom: native, maxZoom: 20 })
const all: Array<Source & { show: boolean }> = [
  { name: 'Bing (today)', note: 'Not permitted: no key, could stop any time', show: true, layer: new BingAerialLayer('', opts('&copy; Bing Maps')) },
  { name: 'Esri World Imagery', note: '2M tiles a month free, then stops', show: true, layer: esri ? L.tileLayer(`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${esri}`, opts('Powered by <a href="https://www.esri.com">Esri</a> | Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community')) : null },
  { name: 'MapTiler Satellite', note: '100k requests a month free, then pauses', show: Boolean(maptiler), layer: L.tileLayer(`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}?key=${maptiler ?? ''}`, opts('&copy; MapTiler', 20)) },
  { name: 'Mapbox Satellite', note: '750k tiles a month free, then bills', show: Boolean(mapbox), layer: L.tileLayer(`https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}.jpg90?access_token=${mapbox ?? ''}`, opts('&copy; Mapbox &copy; OpenStreetMap')) },
  { name: 'No imagery', note: 'What you see if the source fails: the pattern on a plain background', show: true, layer: null }
]
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T
const select = $<HTMLSelectElement>('dz')
for (const dz of DROP_ZONES) select.add(new Option(dz.name, dz.value))
select.value = 'langar'

const wind = { speed: 10, from: 240 }
const maps: L.Map[] = []
const draws: Array<(at: L.LatLngLiteral) => void> = []
let syncing = false
for (const s of all.filter(x => x.show)) {
  const pane = document.createElement('div'); pane.className = 'pane'
  pane.innerHTML = '<div class="map"></div><div class="label"><b></b> <span></span> <span class="bad"></span></div>'
  const [title, note, bad] = [pane.querySelector('b')!, pane.querySelectorAll('span')[0]!, pane.querySelector('.bad')!]
  title.textContent = s.name; note.textContent = s.note
  $('panes').append(pane)
  const map = L.map(pane.querySelector<HTMLElement>('.map')!, { center: [52.89, -0.9], zoom: 17, zoomControl: false, maxZoom: 20 })
  if (s.layer !== null) {
    let failed = 0
    s.layer.on('tileerror', () => { bad.textContent = `${++failed} tiles failed` }).addTo(map)
  } else if (s.name !== 'No imagery') bad.textContent = 'Waiting for an API key'
  const line = L.polyline([], { color: s.name === 'No imagery' ? '#333' : 'yellow', weight: 3 }).addTo(map)
  const target = L.circleMarker([0, 0], { radius: 6, color: '#fff', weight: 2, fillColor: '#0d6efd', fillOpacity: 1 }).addTo(map)
  draws.push(at => {
    const r = computePattern(at, { winds: { final: wind, base: wind, downWind: wind }, canopySpeed: 20, glideRatio: 2.5, downWindHeight: 1000, baseHeight: 600, finalHeight: 300, rightHandPattern: false, straightFlight: false })
    line.setLatLngs(r.ok ? r.points : []); target.setLatLng(at)
  })
  map.on('move zoomend', () => {
    if (syncing) return
    syncing = true
    for (const m of maps) if (m !== map) m.setView(map.getCenter(), map.getZoom(), { animate: false })
    syncing = false
    $('zoom').textContent = `now ${map.getZoom()}`
  })
  maps.push(map)
}
function show (): void {
  const dz = DROP_ZONES.find(z => z.value === select.value)!
  for (const d of draws) d(dz.coordinates)
  maps[0]!.setView(dz.coordinates, maps[0]!.getZoom(), { animate: false })
}
const step = (n: number): void => { select.selectedIndex = (select.selectedIndex + n + select.options.length) % select.options.length; show() }
select.onchange = show; $('prev').onclick = () => step(-1); $('next').onclick = () => step(1)
document.querySelectorAll<HTMLButtonElement>('[data-z]').forEach(b => { b.onclick = () => maps[0]!.setZoom(Number(b.dataset.z)) })
// Panes shrink as others are added, and on rotation: re-measure, then centre
new ResizeObserver(() => { for (const m of maps) m.invalidateSize({ animate: false }); show() }).observe($('panes'))
for (const m of maps) m.invalidateSize({ animate: false })
show()
