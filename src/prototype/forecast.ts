// PROTOTYPE (throwaway): Open-Meteo wind profile for a point, and per-leg averages.
import type { LatLng } from '../pattern'

export interface Wind { speed: number, from: number }
export interface HourProfile { time: string, levels: Array<{ metres: number, u: number, v: number }> }
export interface Forecast { elevation: number, hours: HourProfile[] }

const HEIGHTS = [10, 80, 120, 180] as const
const PRESSURES = [975, 950, 925] as const

export async function fetchForecast (at: LatLng): Promise<Forecast> {
  const vars = [
    ...HEIGHTS.flatMap(h => [`wind_speed_${h}m`, `wind_direction_${h}m`]),
    ...PRESSURES.flatMap(p => [`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `geopotential_height_${p}hPa`])
  ]
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: String(at.lat),
    longitude: String(at.lng),
    hourly: vars.join(','),
    wind_speed_unit: 'mph',
    timezone: 'auto',
    forecast_hours: '12'
  }).toString()
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const data = await res.json()
  const h = data.hourly
  const hours: HourProfile[] = h.time.map((time: string, i: number) => {
    const levels = [
      ...HEIGHTS.map(m => ({ metres: m, ...toUV(h[`wind_speed_${m}m`][i], h[`wind_direction_${m}m`][i]) })),
      ...PRESSURES.map(p => ({ metres: h[`geopotential_height_${p}hPa`][i] - data.elevation, ...toUV(h[`wind_speed_${p}hPa`][i], h[`wind_direction_${p}hPa`][i]) }))
    ].filter(l => Number.isFinite(l.u) && l.metres > 0).sort((a, b) => a.metres - b.metres)
    return { time, levels }
  })
  return { elevation: data.elevation, hours }
}

// u, v point the way the wind blows TO (east, north)
function toUV (speed: number, from: number): { u: number, v: number } {
  const to = (from + 180) * Math.PI / 180
  return { u: speed * Math.sin(to), v: speed * Math.cos(to) }
}

export function fromUV (u: number, v: number): Wind {
  const to = Math.atan2(u, v) * 180 / Math.PI
  return { speed: Math.hypot(u, v), from: ((to + 180) % 360 + 360) % 360 }
}

export function windAt (hour: HourProfile, feet: number): Wind {
  const m = feet * 0.3048
  const ls = hour.levels
  const first = ls[0]!
  if (m <= first.metres) return fromUV(first.u, first.v)
  for (let i = 1; i < ls.length; i++) {
    const a = ls[i - 1]!; const b = ls[i]!
    if (m <= b.metres) {
      const t = (m - a.metres) / (b.metres - a.metres)
      return fromUV(a.u + t * (b.u - a.u), a.v + t * (b.v - a.v))
    }
  }
  const last = ls[ls.length - 1]!
  return fromUV(last.u, last.v)
}

/** Vector average of the wind between two heights in feet. */
export function windBetween (hour: HourProfile, lowFeet: number, highFeet: number): Wind {
  let u = 0; let v = 0; const n = 20
  for (let i = 0; i <= n; i++) {
    const w = windAt(hour, lowFeet + (highFeet - lowFeet) * i / n)
    const to = (w.from + 180) * Math.PI / 180
    u += w.speed * Math.sin(to); v += w.speed * Math.cos(to)
  }
  return fromUV(u / (n + 1), v / (n + 1))
}
