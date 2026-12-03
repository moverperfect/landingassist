import { describe, expect, it } from 'vitest'
import { forecastUrl, parseForecast, windAt, windBetween, type ForecastHour } from './forecast'

// Made-up figures in Open-Meteo's response shape, for a drop zone 34 m above sea level
const response = {
  elevation: 34,
  hourly: {
    time: ['2026-12-02T22:00', '2026-12-02T23:00'],
    wind_speed_10m: [5, 6],
    wind_direction_10m: [360, 10],
    wind_speed_80m: [10, 12],
    wind_direction_80m: [10, 20],
    wind_speed_120m: [14, 15],
    wind_direction_120m: [20, 20],
    wind_speed_180m: [20, null],
    wind_direction_180m: [30, null],
    wind_speed_975hPa: [24, 25],
    wind_direction_975hPa: [30, 30],
    geopotential_height_975hPa: [334, 334],
    wind_speed_950hPa: [30, 30],
    wind_direction_950hPa: [40, 40],
    geopotential_height_950hPa: [534, 534],
    // Below the ground at this drop zone, so it must be left out
    wind_speed_925hPa: [99, 99],
    wind_direction_925hPa: [0, 0],
    geopotential_height_925hPa: [20, 20]
  }
}

const metres = (hour: ForecastHour | undefined): number[] => hour?.levels.map(l => Math.round(l.metres)) ?? []
function hourOf (hours: ForecastHour[], i: number): ForecastHour {
  const hour = hours[i]
  if (hour === undefined) throw new Error(`no forecast hour ${i}`)
  return hour
}
const feet = (m: number): number => m / 0.3048

describe('parseForecast', () => {
  const hours = parseForecast(response)

  it('reads every hour, with height and pressure levels above the ground, lowest first', () => {
    expect(hours.map(h => h.time)).toEqual(['2026-12-02T22:00', '2026-12-02T23:00'])
    expect(metres(hours[0])).toEqual([10, 80, 120, 180, 300, 500])
  })

  it('leaves out levels with missing values', () => {
    expect(metres(hours[1])).toEqual([10, 80, 120, 300, 500])
  })

  it.each([
    ['nothing', undefined],
    ['an error body', { error: true, reason: 'Invalid' }],
    ['no elevation', { hourly: { time: [] } }]
  ])('rejects %s', (_, body) => {
    expect(() => parseForecast(body)).toThrow(/unexpected shape/)
  })
})

describe('windAt', () => {
  const hour = hourOf(parseForecast(response), 0)

  it('gives the forecast wind exactly at a forecast level', () => {
    const wind = windAt(hour, feet(80))
    expect(wind.speed).toBeCloseTo(10, 9)
    expect(wind.from).toBeCloseTo(10, 9)
  })

  it('interpolates between levels', () => {
    // Halfway between 120 m (14 mph from 20°) and 180 m (20 mph from 30°)
    const wind = windAt(hour, feet(150))
    expect(wind.speed).toBeGreaterThan(16.9)
    expect(wind.speed).toBeLessThan(17)
    expect(wind.from).toBeCloseTo(25.9, 0)
  })

  it('uses the lowest level near the ground and the highest above the top', () => {
    expect(windAt(hour, 0).speed).toBeCloseTo(5, 9)
    expect(windAt(hour, 5000).speed).toBeCloseTo(30, 9)
  })

  it('gives no wind, rather than an error, for a blank height', () => {
    expect(Number.isNaN(windAt(hour, NaN).speed)).toBe(true)
    expect(Number.isNaN(windBetween(hour, 300, NaN).speed)).toBe(true)
  })

  it('interpolates across north without swinging round through south', () => {
    // 10 m: 5 mph from 360°; 80 m: 10 mph from 10°
    const wind = windAt(hour, feet(45))
    expect(wind.from > 355 || wind.from < 10).toBe(true)
  })
})

describe('windBetween', () => {
  it('averages as vectors, so winds either side of north average to north', () => {
    const hour: ForecastHour = {
      time: 't',
      levels: [
        { metres: 0, east: -Math.sin(Math.PI / 18) * 10, north: -Math.cos(Math.PI / 18) * 10 },
        { metres: 100, east: Math.sin(Math.PI / 18) * 10, north: -Math.cos(Math.PI / 18) * 10 }
      ]
    }
    const wind = windBetween(hour, 0, feet(100))
    expect(Math.min(wind.from, 360 - wind.from)).toBeCloseTo(0, 6)
  })

  it('equals the level wind when the wind doesn\'t change with height', () => {
    const hour: ForecastHour = { time: 't', levels: [{ metres: 10, east: 3, north: 4 }] }
    expect(windBetween(hour, 300, 600).speed).toBeCloseTo(5, 9)
  })
})

describe('forecastUrl', () => {
  it('asks Open-Meteo for mph winds at every level, in local time', () => {
    const url = new URL(forecastUrl({ lat: 52.8906, lng: -0.905659 }))
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast')
    expect(url.searchParams.get('wind_speed_unit')).toBe('mph')
    expect(url.searchParams.get('timezone')).toBe('auto')
    expect(url.searchParams.get('hourly')?.split(',')).toContain('geopotential_height_950hPa')
  })
})
