import { windAt, type ForecastHour } from './forecast'
import { DEFAULT_SPEED_UNIT, speedText, type SpeedUnit } from './speedUnits'

/** The forecast's lowest wind is 10 m up, which is what "at the ground" means in a forecast. */
const GROUND_FEET = 33
/** A day's name needs about a fifth of the chart's width on the smallest phones. */
const LABEL_SHARE = 0.2
const CHART_HEIGHT = 50

export interface HourWind { ground: number, top: number }

/** The forecast wind speed at the ground and at `topFeet`, where the pattern starts, for each hour. */
export function hourWinds (hours: readonly ForecastHour[], topFeet: number): HourWind[] {
  return hours.map(hour => ({ ground: windAt(hour, GROUND_FEET).speed, top: windAt(hour, topFeet).speed }))
}

/** Where each day starts, with its name when there's room for it. */
export function dayMarks (hours: readonly ForecastHour[]): Array<{ index: number, label: string }> {
  // By date rather than by looking for midnight, so a clock change can't hide a day
  const date = (hour: ForecastHour): string => hour.time.slice(0, 10)
  const starts = hours.flatMap((hour, i) => i === 0 || date(hour) !== date(hours[i - 1] ?? hour) ? [{ hour, index: i }] : [])
  return starts.map(({ hour, index }, day) => {
    const end = starts[day + 1]?.index ?? hours.length
    const name = ['Today', 'Tomorrow'][day] ?? new Date(`${hour.time}:00`).toLocaleDateString('en-GB', { weekday: 'short' })
    return { index, label: (end - index) / hours.length >= LABEL_SHARE ? name : '' }
  })
}

export interface HourChart {
  /** Draws a bar for each hour, against the canopy's speed in mph; `unit` is what the summary is written in. */
  draw: (hours: readonly ForecastHour[], topFeet: number, canopySpeed: number, unit: SpeedUnit) => void
  /** Moves the cursor to an hour and describes its wind. */
  select: (index: number) => void
}

/** The wind for every hour, drawn behind the hour slider so that calmer hours can be seen while choosing one. */
export function createHourChart (chart: HTMLElement, summary: HTMLElement): HourChart {
  const svg = chart.querySelector('svg')
  if (svg === null) throw new Error('The hour chart has no svg')
  svg.setAttribute('preserveAspectRatio', 'none')
  const shape = (name: 'rect' | 'path'): Element => document.createElementNS(svg.namespaceURI, name)
  const days = document.createElement('div')
  days.className = 'hour-days'
  const cursor = document.createElement('div')
  cursor.className = 'hour-cursor'
  svg.after(days)
  chart.append(cursor)

  let winds: HourWind[] = []
  let topFeet = NaN
  let canopySpeed = NaN
  let speedUnit = DEFAULT_SPEED_UNIT

  const bar = (index: number, speed: number, scale: number, part: string): Element => {
    const rect = shape('rect')
    const height = speed * scale
    for (const [name, value] of Object.entries({ x: index + 0.1, y: CHART_HEIGHT - height, width: 0.8, height })) rect.setAttribute(name, String(value))
    rect.setAttribute('class', `${part}${speed >= canopySpeed ? ' too-strong' : ''}`)
    return rect
  }

  return {
    draw: (hours, feet, canopy, unit) => {
      topFeet = feet
      canopySpeed = canopy
      speedUnit = unit
      winds = Number.isFinite(feet) ? hourWinds(hours, feet) : []
      chart.style.setProperty('--hours', String(Math.max(1, hours.length)))
      svg.setAttribute('viewBox', `0 0 ${Math.max(1, hours.length)} ${CHART_HEIGHT}`)
      // Room above the canopy line, so it's clear how far over or under it an hour is
      const known = Number.isFinite(canopy) && canopy > 0
      const scale = CHART_HEIGHT / Math.max(1, known ? canopy * 1.5 : 0, ...winds.map(wind => Math.max(wind.top, wind.ground)))
      svg.replaceChildren(...winds.flatMap((wind, i) => [bar(i, wind.top, scale, 'wind-top'), bar(i, wind.ground, scale, 'wind-ground')]))
      if (known && winds.length > 0) {
        const line = shape('path')
        line.setAttribute('class', 'canopy-line')
        line.setAttribute('d', `M0 ${CHART_HEIGHT - canopy * scale}H${hours.length}`)
        svg.append(line)
      }
      days.replaceChildren(...dayMarks(hours).map(({ index, label }) => {
        const mark = document.createElement('span')
        mark.textContent = label
        mark.style.left = `${(index / hours.length) * 100}%`
        return mark
      }))
    },
    select: index => {
      const wind = winds[index]
      cursor.hidden = wind === undefined
      cursor.style.setProperty('--hour', String(index))
      summary.textContent = wind === undefined
        ? ''
        : `Ground ${speedText(wind.ground, speedUnit)}, ${topFeet} ft ${speedText(wind.top, speedUnit)}.${canopySpeed > 0 ? ` Dashed: canopy, ${speedText(canopySpeed, speedUnit, 1)}.` : ''}`
    }
  }
}
