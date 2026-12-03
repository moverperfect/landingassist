import { FEET_TO_METRES, windVector, type LatLng, type Wind } from './pattern'

/** Wind at one height above ground, as a vector pointing the way the wind blows to. */
interface Level {
  metres: number
  east: number
  north: number
}

export interface ForecastHour {
  /** Local time at the drop zone, as Open-Meteo gives it: `2026-12-02T23:00`. */
  time: string
  /** Sorted from the ground up. */
  levels: Level[]
}

const HEIGHT_LEVELS = [10, 80, 120, 180] as const
// Roughly 300 m, 500 m and 750 m above sea level: above the height levels, enough for a 1000 ft pattern
const PRESSURE_LEVELS = [975, 950, 925] as const

export function forecastUrl (at: LatLng, hours = 12): string {
  const hourly = [
    ...HEIGHT_LEVELS.flatMap(m => [`wind_speed_${m}m`, `wind_direction_${m}m`]),
    ...PRESSURE_LEVELS.flatMap(p => [`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `geopotential_height_${p}hPa`])
  ]
  const params = new URLSearchParams({
    latitude: at.lat.toFixed(4),
    longitude: at.lng.toFixed(4),
    hourly: hourly.join(','),
    wind_speed_unit: 'mph',
    timezone: 'auto',
    forecast_hours: String(hours)
  })
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`
}

function toWind (east: number, north: number): Wind {
  const to = (Math.atan2(east, north) * 180) / Math.PI
  return { speed: Math.hypot(east, north), from: (((to + 180) % 360) + 360) % 360 }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/**
 * Turns an Open-Meteo forecast response into wind levels per hour. Pressure levels are
 * placed at their geopotential height above the ground; levels with missing values, or
 * below the ground, are left out. Throws when the response isn't a forecast at all.
 */
export function parseForecast (response: unknown): ForecastHour[] {
  const data = response as { elevation?: unknown, hourly?: Record<string, unknown> }
  const hourly = data?.hourly
  const times = hourly?.time
  if (!isNumber(data?.elevation) || hourly === undefined || !Array.isArray(times)) {
    throw new Error('The forecast came back in an unexpected shape.')
  }
  const elevation = data.elevation
  const series = (name: string): unknown[] => {
    const values = hourly[name]
    return Array.isArray(values) ? values : []
  }
  return times.map((time, i) => {
    const candidates = [
      ...HEIGHT_LEVELS.map(m => ({ metres: m, speed: series(`wind_speed_${m}m`)[i], from: series(`wind_direction_${m}m`)[i] })),
      ...PRESSURE_LEVELS.map(p => {
        const height = series(`geopotential_height_${p}hPa`)[i]
        return { metres: isNumber(height) ? height - elevation : NaN, speed: series(`wind_speed_${p}hPa`)[i], from: series(`wind_direction_${p}hPa`)[i] }
      })
    ]
    const levels = candidates
      .filter((l): l is { metres: number, speed: number, from: number } => l.metres > 0 && isNumber(l.speed) && isNumber(l.from))
      .map(l => ({ metres: l.metres, ...windVector({ speed: l.speed, from: l.from }) }))
      .sort((a, b) => a.metres - b.metres)
    return { time: String(time), levels }
  }).filter(hour => hour.levels.length > 0)
}

const NO_WIND: Wind = { speed: NaN, from: NaN }

/** The wind `feet` above the ground, interpolated between the forecast levels either side. */
export function windAt (hour: ForecastHour, feet: number): Wind {
  // A blank height gives no wind, rather than an error, so the pattern can explain itself
  if (!Number.isFinite(feet)) return NO_WIND
  const metres = feet * FEET_TO_METRES
  const { levels } = hour
  const below = [...levels].reverse().find(l => l.metres <= metres)
  const above = levels.find(l => l.metres >= metres)
  // Below the lowest level or above the highest, use the nearest one
  const a = below ?? above
  const b = above ?? below
  if (a === undefined || b === undefined) throw new Error('This forecast hour has no wind levels.')
  const t = b.metres === a.metres ? 0 : (metres - a.metres) / (b.metres - a.metres)
  return toWind(a.east + t * (b.east - a.east), a.north + t * (b.north - a.north))
}

/** The average wind between two heights in feet, averaged as vectors so directions either side of north mix properly. */
export function windBetween (hour: ForecastHour, lowFeet: number, highFeet: number, samples = 20): Wind {
  let east = 0
  let north = 0
  for (let i = 0; i <= samples; i++) {
    const wind = windAt(hour, lowFeet + ((highFeet - lowFeet) * i) / samples)
    const v = windVector(wind)
    east += v.east
    north += v.north
  }
  return toWind(east / (samples + 1), north / (samples + 1))
}

export async function fetchForecast (at: LatLng, signal?: AbortSignal): Promise<ForecastHour[]> {
  const response = await fetch(forecastUrl(at), { signal })
  if (!response.ok) throw new Error(`The forecast service answered ${response.status}.`)
  return parseForecast(await response.json())
}
