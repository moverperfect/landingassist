// PROTOTYPE for #43 (throwaway, never merge): just enough unit handling to make the controls real.
// Everything inside the page stays in mph; this only changes what's shown and typed. The unit isn't saved.
export type Unit = 'mph' | 'knots' | 'km/h'
export const UNITS: readonly Unit[] = ['mph', 'knots', 'km/h']
const PER_MPH: Record<Unit, number> = { mph: 1, knots: 1.609344 / 1.852, 'km/h': 1.609344 }

let unit: Unit = 'mph'
const listeners: Array<() => void> = []
export const currentUnit = (): Unit => unit
export const onUnit = (listener: () => void): void => { listeners.push(listener) }
export function setUnit (next: Unit): void {
  unit = next
  for (const listener of listeners) listener()
}
export const fromMph = (mph: number): number => mph * PER_MPH[unit]
export const toMph = (shown: number): number => shown / PER_MPH[unit]
export const wholeSpeed = (mph: number): string => `${fromMph(mph).toFixed(0)} ${unit}`
/** Canopy speed: at most one decimal. */
export const canopyFigure = (mph: number): string => Number.isFinite(mph) ? String(Number(fromMph(mph).toFixed(1))) : ''
