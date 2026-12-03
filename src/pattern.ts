import { Geodesic } from 'geographiclib-geodesic'

export interface LatLng {
  lat: number
  lng: number
}

/** Heights in feet. Wind and canopy speed in any unit, as long as both match. */
export interface PatternInputs {
  windSpeed: number
  /** Degrees the wind blows from. */
  windBearing: number
  canopySpeed: number
  glideRatio: number
  downWindHeight: number
  baseHeight: number
  finalHeight: number
  rightHandPattern: boolean
  /** Two 90° turns, crabbing into the wind on base, instead of facing across the wind. */
  straightFlight: boolean
}

export interface Pattern {
  ok: true
  /** Landing point, start of final, start of base, start of downwind. */
  points: [LatLng, LatLng, LatLng, LatLng]
  /** Short line from the start of base showing the crab heading. */
  crabLine: [LatLng, LatLng]
  /** Degrees. */
  crabAngle: number
}

export type PatternResult = Pattern | { ok: false, warning: string }

const FEET_TO_METRES = 0.3048
const toDegrees = (radians: number): number => (radians * 180) / Math.PI

/** The point `distance` feet from `from` along `bearing` degrees, on the WGS84 ellipsoid. */
export function destination (from: LatLng, distance: number, bearing: number): LatLng {
  const { lat2, lon2 } = Geodesic.WGS84.Direct(from.lat, from.lng, bearing, distance * FEET_TO_METRES)
  if (lat2 === undefined || lon2 === undefined) throw new Error('GeographicLib returned no destination')
  return { lat: lat2, lng: lon2 }
}

/** Why no pattern can be drawn for these inputs, or null when it can. */
export function getInputWarning (inputs: PatternInputs): string | null {
  const { windSpeed, windBearing, canopySpeed, glideRatio, downWindHeight, baseHeight, finalHeight } = inputs
  // Negated comparisons so that blank (NaN) inputs fail too
  if (!(windSpeed >= 0)) return 'Enter a wind speed of 0 or more.'
  if (!Number.isFinite(windBearing)) return 'Enter a wind direction in degrees.'
  if (!(canopySpeed > 0)) return 'Enter a canopy speed above 0.'
  if (!(glideRatio > 0)) return 'Enter a glide ratio above 0.'
  if (windSpeed >= canopySpeed) {
    return 'The wind is as fast as or faster than your canopy, so you would ' +
      'make no headway or go backwards on final. No pattern can be planned: ' +
      'talk to your instructor before jumping.'
  }
  if (!(downWindHeight > baseHeight && baseHeight > finalHeight && finalHeight > 0)) {
    return 'Heights must go downwind > base > final > 0 ft.'
  }
  return null
}

/** Works the pattern backwards from the landing point: final, then base, then downwind. */
export function computePattern (landing: LatLng, inputs: PatternInputs): PatternResult {
  const warning = getInputWarning(inputs)
  if (warning !== null) return { ok: false, warning }

  const {
    windSpeed, windBearing, canopySpeed, glideRatio,
    downWindHeight, baseHeight, finalHeight, rightHandPattern, straightFlight
  } = inputs
  // Which way base turns off the wind line: +1 for a left-hand pattern, -1 for right-hand
  const side = rightHandPattern ? -1 : 1

  // Final is flown into the wind, so it starts downwind of the landing point
  const finalDistance = finalHeight * glideRatio * (1 - windSpeed / canopySpeed)
  const finalStart = destination(landing, finalDistance, windBearing + 180)

  let baseDistance: number
  let baseBearing: number
  let crabAngle: number
  if (straightFlight) {
    // Ground track square to the wind, crabbing into it
    baseDistance = (baseHeight - finalHeight) * glideRatio *
      (Math.sqrt(canopySpeed ** 2 - windSpeed ** 2) / canopySpeed)
    baseBearing = windBearing + 90 * side + 180
    crabAngle = toDegrees(Math.asin(windSpeed / canopySpeed))
  } else {
    // Facing across the wind, so the ground track drifts downwind
    baseDistance = (baseHeight - finalHeight) * glideRatio *
      (Math.hypot(canopySpeed, windSpeed) / canopySpeed)
    baseBearing = windBearing - side * toDegrees(Math.atan(canopySpeed / windSpeed))
    crabAngle = 90 - toDegrees(Math.atan(canopySpeed / windSpeed))
  }
  const baseStart = destination(finalStart, baseDistance, baseBearing)
  const crabEnd = destination(baseStart, 0.5 * baseDistance, baseBearing + 180 - side * crabAngle)

  // Downwind is flown with the wind, so it starts upwind of the base turn
  const downWindDistance = (downWindHeight - baseHeight) * glideRatio *
    ((windSpeed + canopySpeed) / canopySpeed)
  const downWindStart = destination(baseStart, downWindDistance, windBearing)

  return {
    ok: true,
    points: [landing, finalStart, baseStart, downWindStart],
    crabLine: [baseStart, crabEnd],
    crabAngle
  }
}
