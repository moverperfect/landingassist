import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import type { LatLng, PatternResult } from './pattern'

/** Bing Maps aerial tiles, addressed by quadkey and spread over five servers. */
export class BingAerialLayer extends L.TileLayer {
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

export interface PatternMap {
  /** Where the canopy lands: the marker, moved by tapping the map. */
  landing: () => LatLng
  moveLanding: (to: LatLng, pan?: boolean) => void
  onTap: (handler: () => void) => void
  draw: (result: PatternResult) => void
  /** Zooms to the pattern, keeping it clear of the panels floating over the map. */
  fit: (result: PatternResult | undefined) => void
}

export function createPatternMap (container: HTMLElement, start: LatLng): PatternMap {
  // Phones zoom by pinching, and a zoom control would sit under the floating panels
  const wide = window.matchMedia('(min-width: 600px)').matches
  const map = L.map(container, { center: start, zoom: 16, zoomControl: false })
  if (wide) L.control.zoom({ position: 'bottomright' }).addTo(map)
  new BingAerialLayer('', { attribution: '&copy; <a href="https://bing.com/maps">Bing Maps</a>' }).addTo(map)
  const pattern = L.polyline([], { color: 'yellow' }).addTo(map)
  const crabLine = L.polyline([], { color: 'yellow', dashArray: '5,10' }).addTo(map)
  const marker = L.marker(start).addTo(map)
  const tapHandlers: Array<() => void> = []
  map.on('click', (e: L.LeafletMouseEvent) => {
    marker.setLatLng(e.latlng)
    for (const handler of tapHandlers) handler()
  })
  return {
    landing: () => marker.getLatLng(),
    moveLanding: (to, pan = false) => {
      marker.setLatLng(to)
      if (pan) map.panTo(to)
    },
    onTap: handler => { tapHandlers.push(handler) },
    draw: result => {
      pattern.setLatLngs(result.ok ? result.points : [])
      crabLine.setLatLngs(result.ok ? result.crabLine : [])
    },
    fit: result => {
      if (result?.ok !== true) return
      const top = document.getElementById('top-panel')?.getBoundingClientRect().bottom ?? 0
      const chips = document.getElementById('leg-chips')?.getBoundingClientRect()
      const bottom = chips === undefined ? 0 : window.innerHeight - chips.top
      map.fitBounds(L.latLngBounds(result.points), { paddingTopLeft: [16, top + 16], paddingBottomRight: [16, bottom + 16], maxZoom: 17 })
    }
  }
}
