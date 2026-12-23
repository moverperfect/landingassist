import { describe, expect, it } from 'vitest'
import { fromMph, isSpeedUnit, SPEED_UNITS, speedFigure, speedText, toMph } from './speedUnits'

describe('converting speeds', () => {
  // 10 knots is 18.52 km/h by definition, and 11.50779448 mph
  it.each([['mph', 11.50779448], ['knots', 10], ['km/h', 18.52]] as const)('reads the same speed in %s both ways', (unit, speed) => {
    expect(fromMph(11.50779448, unit)).toBeCloseTo(speed, 7)
    expect(toMph(speed, unit)).toBeCloseTo(11.50779448, 7)
  })

  it.each(SPEED_UNITS)('keeps no wind and a blank as they are in %s', unit => {
    expect(fromMph(0, unit)).toBe(0)
    expect(toMph(0, unit)).toBe(0)
    expect(toMph(NaN, unit)).toBeNaN()
  })
})

describe('showing speeds', () => {
  it.each([['mph', '24 mph'], ['knots', '21 knots'], ['km/h', '39 km/h']] as const)('rounds a wind to a whole number of %s', (unit, text) => {
    expect(speedText(24, unit)).toBe(text)
  })

  it('gives a canopy speed one decimal, only when it needs it', () => {
    expect(speedText(20, 'knots', 1)).toBe('17.4 knots')
    expect(speedText(20, 'mph', 1)).toBe('20 mph')
  })

  it('says 1 knot, but 0 knots', () => {
    expect(speedText(1.2, 'knots')).toBe('1 knot')
    expect(speedText(0, 'knots')).toBe('0 knots')
  })

  it('leaves the figure blank when there is no speed', () => {
    expect(speedFigure(NaN, 'knots')).toBe('')
  })
})

describe('isSpeedUnit', () => {
  it('turns away anything but the three units', () => {
    expect(['mph', 'knots', 'km/h'].every(isSpeedUnit)).toBe(true)
    expect([null, '', 'kn', 'toString'].some(isSpeedUnit)).toBe(false)
  })
})
