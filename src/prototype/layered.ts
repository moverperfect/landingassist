// PROTOTYPE (throwaway): pattern with a different wind on each leg, by vector sums.
// Pattern lines up with the final-leg wind; each leg's ground track = (air + wind) × time.
import { destination, type LatLng, type PatternResult } from '../pattern'
import type { Wind } from './forecast'

export interface LayeredInputs {
  final: Wind
  base: Wind
  downWind: Wind
  canopySpeed: number
  glideRatio: number
  downWindHeight: number
  baseHeight: number
  finalHeight: number
  rightHandPattern: boolean
  straightFlight: boolean
}

export interface LayeredPattern { result: PatternResult, crabs: { final: number, base: number, downWind: number } }

const rad = (d: number): number => d * Math.PI / 180
const deg = (r: number): number => r * 180 / Math.PI

/** Ground displacement (east, north, feet) flying `heading` or tracking `track`, losing `height`. */
function leg (direction: number, wind: Wind, height: number, i: LayeredInputs): { e: number, n: number, crab: number } | string {
  const c = i.canopySpeed
  const to = rad(wind.from + 180)
  const wu = wind.speed * Math.sin(to); const wv = wind.speed * Math.cos(to)
  let heading = direction
  let crab = 0
  if (i.straightFlight) {
    const cross = wind.speed * Math.sin(to - rad(direction))
    if (Math.abs(cross) >= c) return 'Crosswind too strong to hold a straight leg.'
    crab = -deg(Math.asin(cross / c))
    heading = direction + crab
  }
  const au = c * Math.sin(rad(heading)); const av = c * Math.cos(rad(heading))
  const gu = au + wu; const gv = av + wv
  if (i.straightFlight && (gu * Math.sin(rad(direction)) + gv * Math.cos(rad(direction))) <= 0) {
    return 'The wind is as fast as or faster than your canopy on one leg: no pattern can be planned.'
  }
  const t = height * i.glideRatio / c
  return { e: gu * t, n: gv * t, crab }
}

function back (p: LatLng, d: { e: number, n: number }): LatLng {
  const dist = Math.hypot(d.e, d.n)
  return destination(p, dist, deg(Math.atan2(d.e, d.n)) + 180)
}

export function computeLayered (landing: LatLng, i: LayeredInputs): LayeredPattern {
  const fail = (warning: string): LayeredPattern => ({ result: { ok: false, warning }, crabs: { final: 0, base: 0, downWind: 0 } })
  if (!(i.downWindHeight > i.baseHeight && i.baseHeight > i.finalHeight && i.finalHeight > 0)) return fail('Heights must go downwind > base > final > 0 ft.')
  if (!(i.canopySpeed > 0) || !(i.glideRatio > 0)) return fail('Enter canopy speed and glide ratio above 0.')
  if (i.final.speed >= i.canopySpeed) return fail('The wind on final is as fast as or faster than your canopy: no pattern can be planned. Talk to your instructor.')
  const H = i.final.from
  const side = i.rightHandPattern ? -1 : 1
  const f = leg(H, i.final, i.finalHeight, i)
  const b = leg(H + 90 * side, i.base, i.baseHeight - i.finalHeight, i)
  const d = leg(H + 180, i.downWind, i.downWindHeight - i.baseHeight, i)
  for (const x of [f, b, d]) if (typeof x === 'string') return fail(x)
  const F = f as { e: number, n: number, crab: number }; const B = b as typeof F; const D = d as typeof F
  const finalStart = back(landing, F)
  const baseStart = back(finalStart, B)
  const downWindStart = back(baseStart, D)
  const crabEnd = destination(baseStart, Math.hypot(B.e, B.n) / 2, H + 90 * side + B.crab)
  return {
    result: { ok: true, points: [landing, finalStart, baseStart, downWindStart], crabLine: [baseStart, crabEnd], crabAngle: Math.abs(B.crab) },
    crabs: { final: F.crab, base: B.crab, downWind: D.crab }
  }
}
