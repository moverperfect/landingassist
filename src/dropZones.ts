import type { LatLng } from './pattern'

export type DropZoneType = 'civilian' | 'tandem-only' | 'military'

export interface DropZone {
  name: string
  /** Stable id, saved on the device to remember the last drop zone. */
  value: string
  type: DropZoneType
  /** The main canopy landing area. */
  coordinates: LatLng
  /** True when the landing target is a best guess from aerial imagery, not checked on the ground. */
  approximate?: boolean
}

/** The drop zone shown on a first visit: the one the site has always opened on. */
export const DEFAULT_DROP_ZONE = 'langar'

export const DROP_ZONE_TYPES: ReadonlyArray<[DropZoneType, string]> = [
  ['civilian', 'Drop zones'],
  ['tandem-only', 'Tandem centres'],
  ['military', 'Military']
]

/**
 * UK drop zones and their main landing areas (#42). Exact: checked by Jack on aerial imagery,
 * or published (Hinton). Approximate: a best guess from Esri Wayback and Bing photos across
 * several years; the app asks jumpers to tap their landing area, and remembers it.
 * Airfield positions and operating status were researched from British Skydiving, OpenStreetMap
 * and the UK AIP in December 2026; some military and closed sites are listed for completeness.
 */
export const DROP_ZONES: readonly DropZone[] = [
  { name: 'Beccles', value: 'beccles', type: 'civilian', coordinates: { lat: 52.434742, lng: 1.618136 } },
  { name: 'Cark', value: 'cark', type: 'civilian', coordinates: { lat: 54.163334, lng: -2.961639 } },
  { name: 'Dunkeswell', value: 'dunkeswell', type: 'civilian', coordinates: { lat: 50.863543, lng: -3.231812 } },
  { name: 'Errol', value: 'errol', type: 'civilian', coordinates: { lat: 56.407562, lng: -3.181079 }, approximate: true },
  { name: 'Grindale', value: 'grindale', type: 'civilian', coordinates: { lat: 54.119408, lng: -0.240004 }, approximate: true },
  { name: 'Hibaldstow', value: 'hibaldstow', type: 'civilian', coordinates: { lat: 53.50039, lng: -0.521915 }, approximate: true },
  { name: 'Hinton', value: 'hinton', type: 'civilian', coordinates: { lat: 52.028190850099, lng: -1.206420618686608 } },
  { name: 'Killykergan', value: 'killykergan', type: 'civilian', coordinates: { lat: 55.016225, lng: -6.663316 }, approximate: true },
  { name: 'Langar', value: 'langar', type: 'civilian', coordinates: { lat: 52.890574, lng: -0.905702 } },
  { name: 'Movenis', value: 'movenis', type: 'civilian', coordinates: { lat: 54.988006, lng: -6.645055 }, approximate: true },
  { name: 'Perranporth', value: 'perranporth', type: 'civilian', coordinates: { lat: 50.328299, lng: -5.179217 }, approximate: true },
  { name: 'Shotton', value: 'shotton', type: 'civilian', coordinates: { lat: 54.765406, lng: -1.386316 }, approximate: true },
  { name: 'Sibson', value: 'sibson', type: 'civilian', coordinates: { lat: 52.556255, lng: -0.388074 }, approximate: true },
  { name: 'St Andrews', value: 'st-andrews', type: 'civilian', coordinates: { lat: 56.183984, lng: -3.219801 }, approximate: true },
  { name: 'Strathallan', value: 'strathallan', type: 'civilian', coordinates: { lat: 56.325534, lng: -3.748476 } },
  { name: 'Tilstock', value: 'tilstock', type: 'civilian', coordinates: { lat: 52.932231, lng: -2.644809 }, approximate: true },
  { name: 'Headcorn', value: 'headcorn', type: 'tandem-only', coordinates: { lat: 51.156609, lng: 0.652048 }, approximate: true },
  { name: 'Llanbedr', value: 'llanbedr', type: 'tandem-only', coordinates: { lat: 52.80472, lng: -4.12722 }, approximate: true },
  { name: 'Boscombe Down', value: 'boscombe-down', type: 'military', coordinates: { lat: 51.150816, lng: -1.749702 }, approximate: true },
  { name: 'Netheravon', value: 'netheravon', type: 'military', coordinates: { lat: 51.244325, lng: -1.758982 } },
  { name: 'South Cerney', value: 'south-cerney', type: 'military', coordinates: { lat: 51.690311, lng: -1.923615 }, approximate: true },
  { name: 'Weston-on-the-Green', value: 'weston-on-the-green', type: 'military', coordinates: { lat: 51.878641, lng: -1.220176 }, approximate: true }
]
