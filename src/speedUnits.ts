export const SPEED_UNITS = ['mph', 'knots', 'km/h'] as const
export type SpeedUnit = typeof SPEED_UNITS[number]
export const DEFAULT_SPEED_UNIT: SpeedUnit = 'knots'

// A mile is 1.609344 km and a nautical mile 1.852 km, both exactly
const PER_MPH: Record<SpeedUnit, number> = { mph: 1, knots: 1.609344 / 1.852, 'km/h': 1.609344 }

export const isSpeedUnit = (value: unknown): value is SpeedUnit => SPEED_UNITS.some(unit => unit === value)

export const fromMph = (mph: number, unit: SpeedUnit): number => mph * PER_MPH[unit]
export const toMph = (speed: number, unit: SpeedUnit): number => speed / PER_MPH[unit]

/** A speed held in mph as a rounded figure in `unit`, or blank when there isn't one. */
export function speedFigure (mph: number, unit: SpeedUnit, decimals = 0): string {
  return Number.isFinite(mph) ? String(Number(fromMph(mph, unit).toFixed(decimals))) : ''
}

/** The same figure with its unit: "17.4 knots", "1 knot". */
export function speedText (mph: number, unit: SpeedUnit, decimals = 0): string {
  const figure = speedFigure(mph, unit, decimals)
  return `${figure} ${unit === 'knots' && figure === '1' ? 'knot' : unit}`
}
