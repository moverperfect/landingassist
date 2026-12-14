// PROTOTYPE seed: generated from dz-seed.json (best guesses). The real list comes from Jack's edits.
import type { LatLng } from './pattern'

export type DropZoneType = 'civilian' | 'tandem-only' | 'military'
export interface DropZone { name: string, value: string, type: DropZoneType, coordinates: LatLng }

export const DROP_ZONES: DropZone[] = [
  { name: "Beccles", value: "beccles", type: "civilian", coordinates: { lat: 52.434953, lng: 1.617994 } },
  { name: "Cark", value: "cark", type: "civilian", coordinates: { lat: 54.163288, lng: -2.961717 } },
  { name: "Chatteris", value: "chatteris", type: "civilian", coordinates: { lat: 52.486413, lng: 0.091302 } },
  { name: "Cockerham", value: "cockerham", type: "civilian", coordinates: { lat: 53.962225, lng: -2.833234 } },
  { name: "Dunkeswell", value: "dunkeswell", type: "civilian", coordinates: { lat: 50.862907, lng: -3.23586 } },
  { name: "Grindale", value: "grindale", type: "civilian", coordinates: { lat: 54.119508, lng: -0.238459 } },
  { name: "Hibaldstow", value: "hibaldstow", type: "civilian", coordinates: { lat: 53.500696, lng: -0.521743 } },
  { name: "Hinton", value: "hinton", type: "civilian", coordinates: { lat: 52.028190850099, lng: -1.206420618686608 } },
  { name: "Langar", value: "langar", type: "civilian", coordinates: { lat: 52.8906, lng: -0.905659 } },
  { name: "Movenis", value: "movenis", type: "civilian", coordinates: { lat: 54.987021, lng: -6.643338 } },
  { name: "Perranporth", value: "perranporth", type: "civilian", coordinates: { lat: 50.32819, lng: -5.179045 } },
  { name: "Shotton", value: "shotton", type: "civilian", coordinates: { lat: 54.765703, lng: -1.386487 } },
  { name: "Sibson", value: "sibson", type: "civilian", coordinates: { lat: 52.555612, lng: -0.387311 } },
  { name: "St Andrews (Fife Airport)", value: "st-andrews", type: "civilian", coordinates: { lat: 56.181418, lng: -3.226311 } },
  { name: "Strathallan", value: "strathallan", type: "civilian", coordinates: { lat: 56.325687, lng: -3.748612 } },
  { name: "Tilstock", value: "tilstock", type: "civilian", coordinates: { lat: 52.927546, lng: -2.645667 } },
  { name: "Headcorn", value: "headcorn", type: "tandem-only", coordinates: { lat: 51.156779, lng: 0.652206 } },
  { name: "Old Sarum", value: "old-sarum", type: "tandem-only", coordinates: { lat: 51.098658, lng: -1.784205 } },
  { name: "Sandown", value: "sandown", type: "tandem-only", coordinates: { lat: 50.654807, lng: -1.180451 } },
  { name: "Swansea", value: "swansea", type: "tandem-only", coordinates: { lat: 51.60124, lng: -4.070499 } },
  { name: "Keevil", value: "keevil", type: "military", coordinates: { lat: 51.313554, lng: -2.111499 } },
  { name: "Netheravon", value: "netheravon", type: "military", coordinates: { lat: 51.244443, lng: -1.759615 } },
  { name: "Weston-on-the-Green", value: "weston-on-the-green", type: "military", coordinates: { lat: 51.878465, lng: -1.219847 } },
  { name: "Errol", value: "errol", type: "civilian", coordinates: { lat: 56.405, lng: -3.18194 } },
  { name: "Killykergan", value: "killykergan", type: "civilian", coordinates: { lat: 55.016324, lng: -6.663487 } },
  { name: "Llanbedr", value: "llanbedr", type: "tandem-only", coordinates: { lat: 52.80906, lng: -4.125465 } },
  { name: "Boscombe Down", value: "boscombe-down", type: "military", coordinates: { lat: 51.151355, lng: -1.75056 } },
  { name: "South Cerney", value: "south-cerney", type: "military", coordinates: { lat: 51.689, lng: -1.9225 } }
]
