import type { DropZone } from './dropZones'
import type { LatLng } from './pattern'

/** Within this distance of a drop zone, "use my location" picks the drop zone. */
export const NEAR_KM = 5

const EARTH_RADIUS_KM = 6371
const toRadians = (degrees: number): number => (degrees * Math.PI) / 180

/** Great-circle distance in km: plenty accurate for "which drop zone is nearest". */
export function distanceKm (a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat)
  const dLng = toRadians(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

export interface ZoneDistance { zone: DropZone, km: number }

/** Drop zones nearest first, each with its distance from `position`. */
export function sortByDistance (position: LatLng, zones: readonly DropZone[]): ZoneDistance[] {
  return zones.map(zone => ({ zone, km: distanceKm(position, zone.coordinates) })).sort((a, b) => a.km - b.km)
}

/** The nearest drop zone, if it's within `withinKm`; otherwise null, to plan where you are. */
export function nearestDropZone (position: LatLng, zones: readonly DropZone[], withinKm = NEAR_KM): ZoneDistance | null {
  const nearest = sortByDistance(position, zones)[0]
  return nearest !== undefined && nearest.km <= withinKm + 1e-9 ? nearest : null
}

/** A position rounded to about 1 km, so a forecast request doesn't reveal exactly where someone is. */
export function forecastPosition (position: LatLng): LatLng {
  return { lat: Math.round(position.lat * 100) / 100, lng: Math.round(position.lng * 100) / 100 }
}
