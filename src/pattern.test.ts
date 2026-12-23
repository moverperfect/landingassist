import { Geodesic } from 'geographiclib-geodesic'
import { describe, expect, it } from 'vitest'
import { computePattern, getInputWarning, type LatLng, type Pattern, type PatternInputs, type Wind } from './pattern'

const langar: LatLng = { lat: 52.8906, lng: -0.905659 }
/** The same wind on every leg, which is what the page assumed before forecasts. */
const everyLeg = (speed: number, from: number): PatternInputs['winds'] => {
  const wind: Wind = { speed, from }
  return { final: wind, base: wind, downWind: wind }
}

const inputs: PatternInputs = {
  winds: everyLeg(10, 60),
  canopySpeed: 20,
  glideRatio: 2.5,
  downWindHeight: 1000,
  baseHeight: 600,
  finalHeight: 300,
  rightHandPattern: false,
  straightFlight: true,
  speedUnit: 'mph'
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

describe('computePattern with one wind on every leg matches the page before forecasts', () => {
  // Recorded from the live page (js/map.js) with the same inputs, at Langar
  it('straight flight', () => {
    const r = pattern()
    expect(r.crabAngles.base).toBeCloseTo(30, 10)
    expectPoints(r.points, [
      [52.8906, -0.905659],
      [52.89008644092246, -0.9071296616263276],
      [52.89162708160535, -0.9086003753960199],
      [52.893681135018944, -0.902717242201372]
    ])
  })

  it('facing across the wind', () => {
    const r = pattern({ straightFlight: false })
    expect(r.crabAngles.base).toBeCloseTo(26.565, 3)
    expectPoints(r.points, [
      [52.8906, -0.905659],
      [52.89008644092246, -0.9071296616263276],
      [52.89237897962622, -0.9073571857753773],
      [52.894433032774266, -0.9014739507684165]
    ])
  })

  it('no wind', () => {
    const r = pattern({ winds: everyLeg(0, 60) })
    expect(r.crabAngles.base).toBeCloseTo(0, 10)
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
    ['wind equal to canopy speed', { winds: everyLeg(20, 60) }, /no headway or go backwards/],
    ['wind faster than canopy', { winds: everyLeg(25, 60) }, /no headway or go backwards/],
    ['blank wind speed', { winds: everyLeg(NaN, 60) }, /wind speed/],
    ['negative wind speed', { winds: everyLeg(-5, 60) }, /wind speed/],
    ['blank wind direction', { winds: everyLeg(10, NaN) }, /wind direction/],
    ['blank wind speed on one leg', { winds: { ...everyLeg(10, 60), base: { speed: NaN, from: 60 } } }, /base/],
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

  it('blames a blank height, not the missing winds it causes', () => {
    expect(getInputWarning({ ...inputs, baseHeight: NaN, winds: everyLeg(NaN, NaN) })).toMatch(/Heights/)
  })

  it('accepts wind just below canopy speed', () => {
    expect(getInputWarning({ ...inputs, winds: everyLeg(19.99, 60) })).toBeNull()
  })
})

describe('computePattern with a different wind on each leg', () => {
  const winds = (overrides: Partial<PatternInputs['winds']>): PatternInputs['winds'] => ({ ...everyLeg(10, 60), ...overrides })

  it('lines the pattern up with the wind on final', () => {
    const [landing, finalStart] = pattern({ winds: winds({ final: { speed: 5, from: 90 } }) }).points
    expect(leg(landing, finalStart).bearing).toBeCloseTo(270, 6)
  })

  it('stretches only the downwind leg when the wind is stronger up there', () => {
    const calm = pattern()
    const r = pattern({ winds: winds({ downWind: { speed: 18, from: 60 } }) })
    expect(r.points[1]).toEqual(calm.points[1])
    expect(r.points[2]).toEqual(calm.points[2])
    expect(leg(r.points[2], r.points[3]).feet).toBeCloseTo(400 * 2.5 * (20 + 18) / 20, 6)
  })

  it('shortens base flown into a headwind, with no crab', () => {
    // Left-hand base is flown towards 150°; a wind from 150° is straight on the nose
    const r = pattern({ winds: winds({ base: { speed: 10, from: 150 } }) })
    expect(leg(r.points[1], r.points[2]).feet).toBeCloseTo(300 * 2.5 * (20 - 10) / 20, 6)
    expect(r.crabAngles.base).toBeCloseTo(0, 6)
  })

  it('crabs base against its own wind, not the wind on final', () => {
    // Final lines up with its own wind, so it never crabs; base still crabs against base's wind
    const r = pattern({ winds: winds({ final: { speed: 5, from: 60 }, base: { speed: 10, from: 60 } }) })
    expect(r.crabAngles.final).toBeCloseTo(0, 6)
    expect(r.crabAngles.base).toBeCloseTo(30, 6)
  })

  it('reports the angle between heading and track on each leg', () => {
    const r = pattern()
    expect(r.crabAngles).toEqual({ final: expect.closeTo(0, 6), base: expect.closeTo(30, 6), downWind: expect.closeTo(0, 6) })
  })

  it('refuses a straight-flight base when the crosswind beats the canopy', () => {
    const r = computePattern(langar, { ...inputs, winds: winds({ base: { speed: 21, from: 60 } }) })
    expect(r).toMatchObject({ ok: false, warning: expect.stringMatching(/base/) })
  })

  it('still draws a facing-across base in that crosswind, drifting with it', () => {
    const r = computePattern(langar, { ...inputs, straightFlight: false, winds: winds({ base: { speed: 21, from: 60 } }) })
    expect(r.ok).toBe(true)
  })

  it('draws the pattern but cautions when an upper leg\'s wind is as fast as the canopy', () => {
    const r = pattern({ winds: winds({ downWind: { speed: 24, from: 60 } }) })
    expect(r.cautions).toEqual([expect.stringMatching(/downwind.*24 mph/i)])
  })

  it.each([['mph', '24 mph'], ['knots', '21 knots'], ['km/h', '39 km/h']] as const)('words that caution in %s without moving the pattern', (speedUnit, text: string) => {
    const windy = winds({ downWind: { speed: 24, from: 60 } })
    const r = pattern({ winds: windy, speedUnit })
    expect(r.cautions).toEqual([expect.stringContaining(`downwind (${text})`)])
    expect(r.points).toEqual(pattern({ winds: windy }).points)
  })

  it('refuses a leg flown into a headwind as fast as the canopy, even facing along it', () => {
    // Downwind is flown towards 240°; a wind from 240° is a headwind on it
    const r = computePattern(langar, { ...inputs, straightFlight: false, winds: winds({ downWind: { speed: 20, from: 240 } }) })
    expect(r).toMatchObject({ ok: false, warning: expect.stringMatching(/downwind.*no headway/) })
  })

  it('reads directions outside 0–360° the same as inside', () => {
    const a = pattern({ winds: everyLeg(10, 60) })
    const b = pattern({ winds: everyLeg(10, 60 - 720) })
    expectPoints(b.points, a.points.map(p => [p.lat, p.lng]))
    expect(b.crabAngles.base).toBeCloseTo(30, 6)
  })

  it('has no cautions in light winds', () => {
    expect(pattern().cautions).toEqual([])
  })
})
