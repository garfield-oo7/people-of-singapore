import { expect, it, vi } from 'vitest'

vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))

import { active, getDistrict } from '../../districts/active'
import { approach, findPath } from '../../nav'
import { chunkAt, CHUNK_COUNT, crossSection, destinations, isWater, paths, shore, walk } from './layout'
import './index'

it('routes from Marine Cove to both eastern destinations', () => {
  const district = getDistrict('eastcoastpark')
  active.def = district
  for (const { x, z } of destinations) {
    expect(approach(district.id, x, z)).toEqual([x, z])
    const route = findPath(district.spawn.x, district.spawn.z, x, z)
    const [endX, endZ] = route?.at(-1) ?? [Infinity, Infinity]
    expect(Math.hypot(endX - x, endZ - z)).toBeLessThan(0.55)
  }
  expect(paths.find(p => p.id === 455246818)?.kind).toBe('footway')
  expect(paths.find(p => p.id === 174718074)?.kind).toBe('cycleway')
})

it('keeps the footpath open and closes the sea across chunk boundaries', () => {
  const district = getDistrict('eastcoastpark')
  expect(chunkAt(walk.minX)).toBe(0)
  expect(chunkAt(walk.maxX)).toBe(CHUNK_COUNT - 1)
  for (const x of [-230, -102, 26, 154, 282, 410]) {
    const pathZ = crossSection(paths[0].pts, x)
    expect(approach(district.id, x, pathZ)).toEqual([x, pathZ])
    const waterZ = crossSection(shore, x) + 0.5
    expect(isWater(x, waterZ)).toBe(true)
    if (waterZ < walk.maxZ) {
      expect(approach(district.id, x, waterZ)).toBeNull()
      expect(district.colliders.some(({ min, max }) => min[0] <= x && max[0] >= x && min[2] <= waterZ && max[2] >= waterZ)).toBe(true)
    }
  }
})
