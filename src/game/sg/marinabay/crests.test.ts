import { describe, expect, it } from 'vitest'
import { triangulate } from '../build'
import { crestRoof, VENUE_ROOFS } from './crests'
import { MB_OSM } from './osm.generated'

describe('Sands venue roof crests', () => {
  it.each(VENUE_ROOFS)('gives the $venue a stepped crown between its eave and crown', (venue) => {
    const strips = MB_OSM.buildings.filter((b) => b.id >= venue.from && b.id <= venue.to)
    expect(strips.length).toBeGreaterThan(10)
    const peaks = strips.map((b) => {
      const roof = crestRoof(b, MB_OSM.buildings)!
      const ys = roof.pieces.flat().map(roof.y)
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(venue.eave - 1e-6)
      expect(Math.max(...ys)).toBeLessThanOrEqual(venue.crown + 1e-6)
      // Every mapped corner stays on the outline the walls follow.
      for (const p of b.poly) expect(roof.ring).toContainEqual(p)
      // No roof triangle collapses once its corners are stored as Float32, as the GPU buffer does.
      const f = (v: number) => Math.fround(v)
      for (const piece of roof.pieces)
        for (const [p, q, r] of triangulate(piece)) {
          const [px, pz, qx, qz, rx, rz] = [p[0], p[1], q[0], q[1], r[0], r[1]].map(f)
          expect(Math.abs((qx - px) * (rz - pz) - (rx - px) * (qz - pz)) / 2).toBeGreaterThan(1e-4)
        }
      return { height: b.height, peak: Math.max(...ys) }
    })
    // Taller mapped strips get taller plates, and the highest reaches the crown.
    for (const a of peaks) for (const b of peaks) if (a.height > b.height) expect(a.peak).toBeGreaterThan(b.peak)
    expect(Math.max(...peaks.map((p) => p.peak))).toBeGreaterThan(venue.crown - 1)
  })

  it('leaves buildings outside the three venues alone', () => {
    for (const id of [827847308, 827847309, 116801003]) {
      const b = MB_OSM.buildings.find((x) => x.id === id)!
      expect(crestRoof(b, MB_OSM.buildings)).toBeNull()
    }
  })
})
