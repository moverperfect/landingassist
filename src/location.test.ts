import { describe, expect, it } from 'vitest'
import { distanceKm, forecastPosition, nearestDropZone, NEAR_KM, sortByDistance } from './location'

// Made-up drop zones on a line of latitude: 0.01° of longitude at 52° N is about 0.685 km
const zones = [
  { name: 'West', value: 'west', type: 'civilian' as const, coordinates: { lat: 52, lng: -1 } },
  { name: 'Middle', value: 'middle', type: 'civilian' as const, coordinates: { lat: 52, lng: -0.5 } },
  { name: 'East', value: 'east', type: 'military' as const, coordinates: { lat: 52, lng: 0 } }
]

describe('distanceKm', () => {
  it('is zero to itself and symmetric', () => {
    const a = { lat: 52, lng: -1 }
    const b = { lat: 53, lng: 0 }
    expect(distanceKm(a, a)).toBe(0)
    expect(distanceKm(a, b)).toBeCloseTo(distanceKm(b, a), 9)
  })

  it('measures a degree of latitude as about 111 km', () => {
    expect(distanceKm({ lat: 52, lng: 0 }, { lat: 53, lng: 0 })).toBeCloseTo(111.2, 0)
  })
})

describe('nearestDropZone', () => {
  it(`picks the nearest drop zone within ${NEAR_KM} km`, () => {
    const result = nearestDropZone({ lat: 52.01, lng: -0.51 }, zones)
    expect(result?.zone.value).toBe('middle')
    expect(result?.km).toBeLessThan(2)
  })

  it(`gives nothing when every drop zone is more than ${NEAR_KM} km away`, () => {
    expect(nearestDropZone({ lat: 52.2, lng: -0.75 }, zones)).toBeNull()
  })

  it('counts a drop zone exactly at the limit as near', () => {
    const atLimit = { lat: 52 + NEAR_KM / 111.195, lng: -0.5 }
    expect(nearestDropZone(atLimit, zones)?.zone.value).toBe('middle')
  })

  it('gives nothing for an empty list', () => {
    expect(nearestDropZone({ lat: 52, lng: 0 }, [])).toBeNull()
  })
})

describe('sortByDistance', () => {
  it('orders drop zones nearest first, with their distances', () => {
    const sorted = sortByDistance({ lat: 52, lng: -0.1 }, zones)
    expect(sorted.map(s => s.zone.value)).toEqual(['east', 'middle', 'west'])
    expect(sorted[0]?.km).toBeCloseTo(6.86, 1)
  })
})

describe('forecastPosition', () => {
  it('rounds a position to two decimals (about 1 km) before it leaves the browser', () => {
    expect(forecastPosition({ lat: 52.123456, lng: -0.987654 })).toEqual({ lat: 52.12, lng: -0.99 })
  })
})
