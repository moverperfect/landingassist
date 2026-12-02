import { Geodesic } from 'geographiclib-geodesic'
import { describe, expect, it } from 'vitest'
import { computePattern, getInputWarning, type LatLng, type Pattern, type PatternInputs } from './pattern'

const langar: LatLng = { lat: 52.8906, lng: -0.905659 }
const inputs: PatternInputs = {
  windSpeed: 10,
  windBearing: 60,
  canopySpeed: 20,
  glideRatio: 2.5,
  downWindHeight: 1000,
  baseHeight: 600,
  finalHeight: 300,
  rightHandPattern: false,
  straightFlight: true
}

function pattern (overrides: Partial<PatternInputs> = {}): Pattern {
  const result = computePattern(langar, { ...inputs, ...overrides })
  if (!result.ok) throw new Error(`expected a pattern, got: ${result.warning}`)
  return result
}

/** Distance in feet and bearing in degrees (0–360) from a to b. */
function leg (a: LatLng, b: LatLng): { feet: number, bearing: number } {
  const { s12 = NaN, azi1 = NaN }: { s12?: number, azi1?: number } = Geodesic.WGS84.Inverse(a.lat, a.lng, b.lat, b.lng)
  return { feet: s12 / 0.3048, bearing: (azi1 + 360) % 360 }
}

/** Smallest angle between two bearings, so 359.9999° and 0° count as close. */
const angleBetween = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

/** Within 1e-9 degrees, about 0.1 mm: GeographicLib 2.2 differs from 1.52 in the last digits. */
function expectPoints (actual: LatLng[], expected: Array<[number, number]>): void {
  expect(actual).toHaveLength(expected.length)
  expected.forEach(([lat, lng], i) => {
    expect(actual[i]?.lat).toBeCloseTo(lat, 9)
    expect(actual[i]?.lng).toBeCloseTo(lng, 9)
  })
}

describe('computePattern matches the page before the TypeScript move', () => {
  // Recorded from the live page (js/map.js) with the same inputs, at Langar
  it('straight flight', () => {
    const r = pattern()
    expect(r.crabAngle).toBeCloseTo(30, 10)
    expectPoints(r.points, [
      [52.8906, -0.905659],
      [52.89008644092246, -0.9071296616263276],
      [52.89162708160535, -0.9086003753960199],
      [52.893681135018944, -0.902717242201372]
    ])
  })

  it('facing across the wind', () => {
    const r = pattern({ straightFlight: false })
    expect(r.crabAngle).toBeCloseTo(26.565, 3)
    expectPoints(r.points, [
      [52.8906, -0.905659],
      [52.89008644092246, -0.9071296616263276],
      [52.89237897962622, -0.9073571857753773],
      [52.894433032774266, -0.9014739507684165]
    ])
  })

  it('no wind', () => {
    const r = pattern({ windSpeed: 0 })
    expect(r.crabAngle).toBe(0)
    expectPoints(r.points, [
      [52.8906, -0.905659],
      [52.88957286359306, -0.9086002884908655],
      [52.89135184071172, -0.9102985117153455],
      [52.89272124217192, -0.906376509567362]
    ])
  })
})

describe('computePattern geometry', () => {
  it('starts final downwind of the landing point, shortened by the headwind', () => {
    const [landing, finalStart] = pattern().points
    const final = leg(landing, finalStart)
    expect(final.feet).toBeCloseTo(300 * 2.5 * (1 - 10 / 20), 6)
    expect(final.bearing).toBeCloseTo(240, 6)
  })

  it('flies a straight-flight base square to the wind, on the left for a left-hand pattern', () => {
    const [, finalStart, baseStart] = pattern().points
    const base = leg(finalStart, baseStart)
    expect(base.feet).toBeCloseTo(300 * 2.5 * Math.sqrt(20 ** 2 - 10 ** 2) / 20, 6)
    // Seen from final (heading 60°), a left-hand base sits to the right of the landing line, at 330°
    expect(base.bearing).toBeCloseTo(330, 6)
  })

  it('mirrors base to the other side for a right-hand pattern', () => {
    const [, finalStart, baseStart] = pattern({ rightHandPattern: true }).points
    expect(leg(finalStart, baseStart).bearing).toBeCloseTo(150, 6)
  })

  it('starts downwind upwind of the base turn, lengthened by the tailwind', () => {
    const [, , baseStart, downWindStart] = pattern().points
    const downWind = leg(baseStart, downWindStart)
    expect(downWind.feet).toBeCloseTo(400 * 2.5 * (30 / 20), 6)
    expect(downWind.bearing).toBeCloseTo(60, 6)
  })

  it('draws the crab line from the start of base, half the base length', () => {
    const r = pattern()
    const [, finalStart, baseStart] = r.points
    expect(r.crabLine[0]).toEqual(baseStart)
    expect(leg(...r.crabLine).feet).toBeCloseTo(leg(finalStart, baseStart).feet / 2, 6)
  })

  it('points the crab line along the heading flown on base, turned into the wind', () => {
    // Base is flown towards 150°; crabbing 30° into a wind from 60° gives a heading of 120°
    expect(leg(...pattern().crabLine).bearing).toBeCloseTo(120, 6)
    // Right-hand: base flown towards 330°, crabbed 30° towards the wind gives 0°
    expect(angleBetween(leg(...pattern({ rightHandPattern: true }).crabLine).bearing, 0)).toBeCloseTo(0, 6)
  })

  it('drifts a facing-across base downwind, mirrored for a right-hand pattern', () => {
    // Base is drawn backwards, from the start of final to the start of base. Flown heading
    // 150° (left-hand) with the wind blowing towards 240°, the track drifts round towards
    // 240°, so the drawn line turns the other way from 330°.
    const drift = 90 - Math.atan(20 / 10) * 180 / Math.PI
    const left = pattern({ straightFlight: false })
    const right = pattern({ straightFlight: false, rightHandPattern: true })
    expect(leg(left.points[1], left.points[2]).bearing).toBeCloseTo(330 + drift, 6)
    expect(leg(right.points[1], right.points[2]).bearing).toBeCloseTo(150 - drift, 6)
  })
})

describe('getInputWarning', () => {
  it.each([
    ['wind equal to canopy speed', { windSpeed: 20 }, /no headway or go backwards/],
    ['wind faster than canopy', { windSpeed: 25 }, /no headway or go backwards/],
    ['blank wind speed', { windSpeed: NaN }, /wind speed/],
    ['negative wind speed', { windSpeed: -5 }, /wind speed/],
    ['blank wind direction', { windBearing: NaN }, /wind direction/],
    ['canopy speed 0', { canopySpeed: 0 }, /canopy speed/],
    ['blank canopy speed', { canopySpeed: NaN }, /canopy speed/],
    ['glide ratio 0', { glideRatio: 0 }, /glide ratio/],
    ['base above downwind', { baseHeight: 1200 }, /Heights/],
    ['base equal to final', { baseHeight: 300 }, /Heights/],
    ['final height 0', { finalHeight: 0 }, /Heights/],
    ['blank final height', { finalHeight: NaN }, /Heights/]
  ])('%s', (_, overrides, message) => {
    const values = { ...inputs, ...overrides }
    expect(getInputWarning(values)).toMatch(message)
    expect(computePattern(langar, values)).toEqual({ ok: false, warning: getInputWarning(values) })
  })

  it('accepts wind just below canopy speed', () => {
    expect(getInputWarning({ ...inputs, windSpeed: 19.99 })).toBeNull()
  })
})
