import { describe, expect, it } from 'vitest'
import type { ForecastHour } from './forecast'
import { dayMarks, hourWinds } from './hourChart'

/** Hours from a local time on, with the same made-up wind: 10 mph at 10 m rising to 30 mph at 310 m. */
function hoursFrom (start: string, count: number): ForecastHour[] {
  return Array.from({ length: count }, (_, i) => ({
    time: new Date(Date.parse(`${start}:00Z`) + i * 3_600_000).toISOString().slice(0, 16),
    levels: [{ metres: 10, east: 10, north: 0 }, { metres: 310, east: 30, north: 0 }]
  }))
}

describe('dayMarks', () => {
  it('names today, tomorrow and the day after, where each starts', () => {
    // Made-up start: 10:00 on Wednesday 2 December 2026
    expect(dayMarks(hoursFrom('2026-12-02T10:00', 48))).toEqual([
      { index: 0, label: 'Today' }, { index: 14, label: 'Tomorrow' }, { index: 38, label: 'Fri' }
    ])
  })

  it('leaves out a name there is no room for, but still marks the day', () => {
    expect(dayMarks(hoursFrom('2026-12-02T21:00', 48))).toEqual([
      { index: 0, label: '' }, { index: 3, label: 'Tomorrow' }, { index: 27, label: 'Fri' }
    ])
  })

  it('finds a new day even when the forecast has no midnight hour', () => {
    const hours = hoursFrom('2026-12-02T10:00', 48).filter(hour => !hour.time.endsWith('T00:00'))
    expect(dayMarks(hours).map(mark => mark.index)).toEqual([0, 14, 37])
  })

  it('has nothing to mark without a forecast', () => {
    expect(dayMarks([])).toEqual([])
  })
})

describe('hourWinds', () => {
  it('gives the wind at the ground and where the pattern starts', () => {
    const [wind] = hourWinds(hoursFrom('2026-12-02T10:00', 1), 160 / 0.3048)
    expect(wind?.ground).toBeCloseTo(10, 1)
    // 160 m is halfway between the two levels
    expect(wind?.top).toBeCloseTo(20, 6)
  })
})
