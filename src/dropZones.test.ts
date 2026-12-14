import { describe, expect, it } from 'vitest'
import { DEFAULT_DROP_ZONE, DROP_ZONE_TYPES, DROP_ZONES } from './dropZones'
import { distanceKm } from './location'

describe('the drop-zone list', () => {
  it('has unique ids and names', () => {
    expect(new Set(DROP_ZONES.map(z => z.value)).size).toBe(DROP_ZONES.length)
    expect(new Set(DROP_ZONES.map(z => z.name)).size).toBe(DROP_ZONES.length)
  })

  it('uses ids that are safe as storage keys', () => {
    for (const zone of DROP_ZONES) expect(zone.value).toMatch(/^[a-z][a-z-]*$/)
  })

  it('includes the default drop zone, with an exact landing target', () => {
    const zone = DROP_ZONES.find(z => z.value === DEFAULT_DROP_ZONE)
    expect(zone).toBeDefined()
    expect(zone?.approximate).not.toBe(true)
  })

  it('puts every drop zone in the UK, in a type the sheet has a heading for', () => {
    const types = new Set(DROP_ZONE_TYPES.map(([type]) => type))
    for (const { name, type, coordinates } of DROP_ZONES) {
      expect(types.has(type), name).toBe(true)
      expect(coordinates.lat, name).toBeGreaterThan(49.8)
      expect(coordinates.lat, name).toBeLessThan(60.9)
      expect(coordinates.lng, name).toBeGreaterThan(-8.7)
      expect(coordinates.lng, name).toBeLessThan(1.8)
    }
  })

  it('has no drop zone listed twice under different names (none within 1 km of another)', () => {
    // Killykergan and Movenis are 3.3 km apart: two sites of one operator, so both are listed
    for (const [i, a] of DROP_ZONES.entries()) {
      for (const b of DROP_ZONES.slice(i + 1)) {
        expect(distanceKm(a.coordinates, b.coordinates), `${a.name}–${b.name}`).toBeGreaterThan(1)
      }
    }
  })
})
