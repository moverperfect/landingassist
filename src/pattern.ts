import { Geodesic } from 'geographiclib-geodesic'
import { speedText, type SpeedUnit } from './speedUnits'

export interface LatLng {
  lat: number
  lng: number
}

/** Speed in the same unit as the canopy speed; `from` is degrees the wind blows from. */
export interface Wind {
  speed: number
  from: number
}

export type Leg = 'final' | 'base' | 'downWind'
export const LEGS: readonly Leg[] = ['downWind', 'base', 'final']
export const LEG_NAMES: Record<Leg, string> = { downWind: 'downwind', base: 'base', final: 'final' }
export const FEET_TO_METRES = 0.3048

/** Heights in feet; wind and canopy speeds in mph. */
export interface PatternInputs {
  /** The wind each leg is flown in, averaged over that leg's heights. */
  winds: Record<Leg, Wind>
  canopySpeed: number
  glideRatio: number
  downWindHeight: number
  baseHeight: number
  finalHeight: number
  rightHandPattern: boolean
  /** Fly each leg's ground track straight, crabbing into the wind, instead of facing along the leg. */
  straightFlight: boolean
  /** The unit to write speeds in; the speeds here stay in mph. */
  speedUnit: SpeedUnit
}

export interface Pattern {
  ok: true
  /** Landing point, start of final, start of base, start of downwind. */
  points: [LatLng, LatLng, LatLng, LatLng]
  /** Short line from the start of base showing the heading flown on base. */
  crabLine: [LatLng, LatLng]
  /** Degrees between heading and ground track on each leg. */
  crabAngles: Record<Leg, number>
  /** Things to know that don't stop the pattern being drawn. */
  cautions: string[]
}

export type PatternResult = Pattern | { ok: false, warning: string }

const toDegrees = (radians: number): number => (radians * 180) / Math.PI
const toRadians = (degrees: number): number => (degrees * Math.PI) / 180

/** The point `distance` feet from `from` along `bearing` degrees, on the WGS84 ellipsoid. */
export function destination (from: LatLng, distance: number, bearing: number): LatLng {
  const { lat2, lon2 } = Geodesic.WGS84.Direct(from.lat, from.lng, bearing, distance * FEET_TO_METRES)
  if (lat2 === undefined || lon2 === undefined) throw new Error('GeographicLib returned no destination')
  return { lat: lat2, lng: lon2 }
}

/** The heights, in feet, each leg is flown between. */
export function legHeights (inputs: Pick<PatternInputs, 'downWindHeight' | 'baseHeight' | 'finalHeight'>): Record<Leg, [number, number]> {
  return {
    final: [0, inputs.finalHeight],
    base: [inputs.finalHeight, inputs.baseHeight],
    downWind: [inputs.baseHeight, inputs.downWindHeight]
  }
}

/** The wind as a vector pointing the way it blows to, in its speed's units east and north. */
export function windVector (wind: Wind): { east: number, north: number } {
  const to = toRadians(wind.from + 180)
  return { east: wind.speed * Math.sin(to), north: wind.speed * Math.cos(to) }
}

/** Smallest angle between two directions, 0–180°, whatever range they're given in. */
const angleBetween = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180)

/** Why no pattern can be drawn for these inputs, or null when it can. */
export function getInputWarning (inputs: PatternInputs): string | null {
  const { winds, canopySpeed, glideRatio, downWindHeight, baseHeight, finalHeight } = inputs
  // Negated comparisons so that blank (NaN) inputs fail too.
  // Heights first: a blank height also leaves its legs without a forecast wind.
  if (!(downWindHeight > baseHeight && baseHeight > finalHeight && finalHeight > 0)) {
    return 'Heights must go downwind > base > final > 0 ft.'
  }
  for (const leg of LEGS) {
    if (!(winds[leg].speed >= 0)) return `Enter a wind speed of 0 or more for ${LEG_NAMES[leg]}.`
    if (!Number.isFinite(winds[leg].from)) return `Enter a wind direction in degrees for ${LEG_NAMES[leg]}.`
  }
  if (!(canopySpeed > 0)) return 'Enter a canopy speed above 0.'
  if (!(glideRatio > 0)) return 'Enter a glide ratio above 0.'
  if (winds.final.speed >= canopySpeed) {
    return 'The wind is as fast as or faster than your canopy, so you would ' +
      'make no headway or go backwards on final. No pattern can be planned: ' +
      'talk to your instructor before jumping.'
  }
  return null
}

interface LegFlight {
  /** Ground displacement over the leg, in feet east and north. */
  east: number
  north: number
  /** Heading flown, in degrees. */
  heading: number
  /** Degrees between heading and ground track. */
  crab: number
}

/**
 * Flies one leg in the direction `track` (degrees) while losing `height` feet.
 * Straight flight holds the track by crabbing into the wind; otherwise the canopy faces
 * along the track and the wind drifts it. Returns a warning when the leg can't be flown.
 */
function flyLeg (leg: Leg, track: number, inputs: PatternInputs): LegFlight | string {
  const { canopySpeed, glideRatio, straightFlight } = inputs
  const wind = inputs.winds[leg]
  const name = LEG_NAMES[leg]
  const push = windVector(wind)
  // Positive when the wind pushes the canopy to the right of its track
  const crossWind = push.east * Math.cos(toRadians(track)) - push.north * Math.sin(toRadians(track))
  let heading = track
  if (straightFlight) {
    if (Math.abs(crossWind) >= canopySpeed) {
      return `The crosswind on ${name} is as fast as your canopy, so you can't hold a straight ` +
        `${name}. No pattern can be planned: talk to your instructor before jumping.`
    }
    heading = track - toDegrees(Math.asin(crossWind / canopySpeed))
  }
  const east = canopySpeed * Math.sin(toRadians(heading)) + push.east
  const north = canopySpeed * Math.cos(toRadians(heading)) + push.north
  const alongTrack = east * Math.sin(toRadians(track)) + north * Math.cos(toRadians(track))
  // Within rounding of zero counts as no headway: a headwind equal to the canopy speed
  if (alongTrack <= canopySpeed * 1e-9) {
    return `The wind on ${name} is as fast as or faster than your canopy, so you would make no ` +
      'headway. No pattern can be planned: talk to your instructor before jumping.'
  }
  // Time spent on the leg is its height loss over the descent rate (canopy speed / glide ratio)
  const [bottom, top] = legHeights(inputs)[leg]
  const time = (top - bottom) * glideRatio / canopySpeed
  const crab = angleBetween(heading, toDegrees(Math.atan2(east, north)))
  return { east: east * time, north: north * time, heading, crab }
}

/** The point the leg started from, given where it ended. */
function legStart (end: LatLng, flight: LegFlight): LatLng {
  return destination(end, Math.hypot(flight.east, flight.north), toDegrees(Math.atan2(flight.east, flight.north)) + 180)
}

/** Works the pattern backwards from the landing point: final, then base, then downwind. */
export function computePattern (landing: LatLng, inputs: PatternInputs): PatternResult {
  const warning = getInputWarning(inputs)
  if (warning !== null) return { ok: false, warning }

  const { winds, canopySpeed, rightHandPattern, speedUnit } = inputs
  // Land into the wind on final; base turns off to the left (+1) or right (-1) of downwind
  const landingHeading = winds.final.from
  const side = rightHandPattern ? -1 : 1
  const final = flyLeg('final', landingHeading, inputs)
  if (typeof final === 'string') return { ok: false, warning: final }
  const base = flyLeg('base', landingHeading + 90 * side, inputs)
  if (typeof base === 'string') return { ok: false, warning: base }
  const downWind = flyLeg('downWind', landingHeading + 180, inputs)
  if (typeof downWind === 'string') return { ok: false, warning: downWind }

  const finalStart = legStart(landing, final)
  const baseStart = legStart(finalStart, base)
  const downWindStart = legStart(baseStart, downWind)
  const crabEnd = destination(baseStart, Math.hypot(base.east, base.north) / 2, base.heading)

  const cautions = LEGS
    .filter(leg => leg !== 'final' && winds[leg].speed >= canopySpeed)
    .map(leg => `The wind on ${LEG_NAMES[leg]} (${speedText(winds[leg].speed, speedUnit)}) is as fast as your ` +
      'canopy or faster: you couldn\'t fly back upwind from there.')

  return {
    ok: true,
    points: [landing, finalStart, baseStart, downWindStart],
    crabLine: [baseStart, crabEnd],
    crabAngles: { final: final.crab, base: base.crab, downWind: downWind.crab },
    cautions
  }
}
