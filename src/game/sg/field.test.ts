import { describe, expect, it } from 'vitest'
import type { OsmRoad } from './osm'
import { contours, fillSlivers, islands, ringArea, roadField, sample } from './field'

const road = (pts: [number, number][], width: number): OsmRoad => ({ id: 1, kind: 'residential', name: null, width, lanes: 2, oneway: false, alley: false, pts })

describe('the street field', () => {
  it('is carriageway on the road and pavement off it', () => {
    const f = roadField([road([[0, -30], [0, 30]], 8)], 20)
    expect(sample(f, 0, 0)).toBeLessThan(0)
    expect(sample(f, 3.5, 0)).toBeLessThan(0)
    expect(sample(f, 6, 0)).toBeGreaterThan(0)
    expect(sample(f, 99, 0)).toBeLessThan(0)
  })

  it('splits the square into one pavement island each side of a road', () => {
    const f = roadField([road([[0, -30], [0, 30]], 8)], 20)
    const parts = islands(contours(f))
    expect(parts).toHaveLength(2)
    for (const p of parts) {
      expect(ringArea(p.outer)).toBeGreaterThan(0)
      // 20 - 4 wide, 40 long
      expect(ringArea(p.outer)).toBeCloseTo(16 * 40, -1)
    }
  })

  it('fills a sliver of pavement left between two carriageways', () => {
    // the right carriageway swerves away for a few metres, opening a small lens of pavement
    const roads = [road([[-2, -30], [-2, 30]], 4), road([[2, -30], [2, -2.5], [3.2, 0], [2, 2.5], [2, 30]], 4)]
    expect(sample(roadField(roads, 20, 0.2, 0.3), 0.5, 0)).toBeGreaterThan(0)
    const f = fillSlivers(roadField(roads, 20, 0.2, 0.3), 12)
    expect(sample(f, 0.5, 0)).toBeLessThan(0)
    expect(islands(contours(f))).toHaveLength(2)
  })

  it('rounds the kerb at a junction', () => {
    const f = roadField([road([[0, -30], [0, 30]], 8), road([[0, 0], [30, 0]], 8)], 20)
    // the corner point a sharp junction would have at (4, 4) is road after blending
    expect(sample(f, 4.2, 4.2)).toBeLessThan(0)
    expect(sample(f, 7, 7)).toBeGreaterThan(0)
  })
})
