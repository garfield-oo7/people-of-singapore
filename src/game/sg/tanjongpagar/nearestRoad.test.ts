import { expect, it, vi } from 'vitest'
import { distToRoad, nearestRoad } from './layout'
import { TP_OSM } from './osm.generated'
import { isCarriageway } from '../field'

vi.mock('@/lib/palette', () => import('../../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))

it('selects the same road on the dense grid, bounding edges and equal-distance junctions', () => {
  const roads = TP_OSM.roads.filter(isCarriageway)
  let ties = 0
  function check(x: number, z: number, radius: number) {
    let best = radius
    let first = null
    let tied = false
    for (const road of roads) {
      const distance = distToRoad(x, z, road) - road.width / 2
      if (distance < best) {
        best = distance
        first = road
        tied = false
      } else if (first && distance === best) tied = true
    }
    if (tied) ties++
    expect(nearestRoad(x, z, radius)).toBe(first)
  }

  let count = 0
  for (let x = -105; x <= 105; x += 3.7) for (let z = -160; z <= 152; z += 4.9) {
    for (const radius of [-1, 0, 3, 12, 32]) { check(x, z, radius); count++ }
  }
  expect(count).toBe(18_240)
  for (const road of roads) {
    const xs = road.pts.map(p => p[0]), zs = road.pts.map(p => p[1])
    const [x, z] = road.pts[0]
    const reach = road.width / 2 + 12
    check(x, z, 12)
    check(Math.min(...xs) - reach, z, 12)
    check(Math.max(...xs) + reach, z, 12)
    check(x, Math.min(...zs) - reach, 12)
    check(x, Math.max(...zs) + reach, 12)
  }
  expect(ties).toBeGreaterThan(0)
}, 30_000)
