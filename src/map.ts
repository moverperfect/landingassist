import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import type { LatLng, PatternResult } from './pattern'

/**
 * Esri World Imagery, through ArcGIS Location Platform (#40). The key is public by nature: it
 * ships in the page. It's a build variable so that it can be replaced, at least yearly,
 * without a code change.
 */
const ESRI_KEY: string = import.meta.env.VITE_ESRI_KEY ?? ''
const ESRI_TILES = 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token={token}'
const ESRI_CREDIT = 'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> | Esri, Vantor, Earthstar Geographics, and the GIS User Community'
// The closest zoom Esri has photos for in the UK; closer than this, Leaflet enlarges them
const ESRI_MAX_ZOOM = 19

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
  /** Called when the aerial photos stop showing (false), and when they come back (true). */
  onImagery: (handler: (showing: boolean) => void) => void
}

/** Reports whether any aerial photo is showing at the current zoom, whenever that changes. */
function watchImagery (tiles: L.TileLayer, changed: (showing: boolean) => void): void {
  // Loaded tiles by zoom: Leaflet keeps the last zoom's tiles for a moment after zooming
  const loaded = new Map<number, number>()
  let zoom = NaN
  let showing = true
  const report = (): void => {
    const now = (loaded.get(zoom) ?? 0) > 0
    if (now === showing) return
    showing = now
    changed(now)
  }
  const count = (z: number, by: number): void => { loaded.set(z, Math.max(0, (loaded.get(z) ?? 0) + by)) }
  const failed = new Set<string>()
  const id = ({ x, y, z }: { x: number, y: number, z: number }): string => [z, x, y].join('/')
  tiles.on('tileloadstart', (e: L.TileEvent) => { zoom = e.coords.z })
  tiles.on('tileload', (e: L.TileEvent) => {
    count(e.coords.z, 1)
    report()
  })
  tiles.on('tileerror', (e: L.TileErrorEvent) => { failed.add(id(e.coords)) })
  // Leaflet announces a failed tile's removal too, but it was never counted
  tiles.on('tileunload', (e: L.TileEvent) => { if (!failed.delete(id(e.coords))) count(e.coords.z, -1) })
  // Every tile in view has now either loaded or failed
  tiles.on('load', report)
}

export function createPatternMap (container: HTMLElement, start: LatLng): PatternMap {
  // Phones zoom by pinching, and a zoom control would sit under the floating panels
  const wide = window.matchMedia('(min-width: 600px)').matches
  const map = L.map(container, { center: start, zoom: 16, zoomControl: false, maxZoom: ESRI_MAX_ZOOM })
  if (wide) L.control.zoom({ position: 'bottomright' }).addTo(map)
  const pattern = L.polyline([], { color: 'yellow' }).addTo(map)
  const crabLine = L.polyline([], { color: 'yellow', dashArray: '5,10' }).addTo(map)
  const marker = L.marker(start).addTo(map)
  const tapHandlers: Array<() => void> = []
  const imageryHandlers: Array<(showing: boolean) => void> = []

  const tiles = L.tileLayer(ESRI_TILES, { token: ESRI_KEY, attribution: ESRI_CREDIT, maxNativeZoom: ESRI_MAX_ZOOM, maxZoom: ESRI_MAX_ZOOM } as unknown as L.TileLayerOptions)
  watchImagery(tiles, showing => {
    // Yellow shows up on photos, but not on the plain background left without them
    for (const line of [pattern, crabLine]) line.setStyle({ color: showing ? 'yellow' : '#222' })
    for (const handler of imageryHandlers) handler(showing)
  })
  tiles.addTo(map)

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
    onImagery: handler => { imageryHandlers.push(handler) },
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
