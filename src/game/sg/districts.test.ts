import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import '../districts'
import { active, getDistrict, walkRectOf, type DistrictDef } from '../districts/active'
import type { DistrictId } from '../districts/registry'
import { buildWalkGrid, findPath, NAV_CELL } from '../nav'

// What every built district promises a player: you start somewhere you can stand, every place people
// hang out is open and can be walked to, the portal lets you through its middle, and nothing is named
// after a bank or a brand.

const BANNED = ['UOB', 'OCBC', 'HSBC', 'DBS', 'MAYBANK', 'CITIBANK', 'CIMB', 'PRUDENTIAL', 'AIA', 'SAMSUNG', 'HITACHI', 'CHEVRON']

const blocked = (d: DistrictDef, x: number, z: number, r = 0.3) =>
  d.colliders.some((b) => b.min[1] < 1.6 && b.max[1] > 0.3 && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r)

describe.each(['tanjongpagar', 'raffles'] as DistrictId[])('%s', (id) => {
  const d = getDistrict(id)
  const r = walkRectOf(d)
  const inside = (x: number, z: number) => x > r.minX + 0.5 && x < r.maxX - 0.5 && z > r.minZ + 0.5 && z < r.maxZ - 0.5
  const places = [
    ['spawn', d.spawn.x, d.spawn.z],
    ['arrival', d.arrival.x, d.arrival.z],
    ...d.breaks.map((b, i) => [`break ${i}`, b.x, b.z]),
    ...Object.entries(d.spots).flatMap(([spot, s]) => s.slots.map(([x, z], i) => [`${spot} ${i}`, x, z])),
  ] as [string, number, number][]

  it('puts every place people stand inside the walkable square and clear of every collider', () => {
    for (const [name, x, z] of places) {
      expect(inside(x, z), `${name} (${x.toFixed(1)}, ${z.toFixed(1)}) is outside the square`).toBe(true)
      expect(blocked(d, x, z), `${name} (${x.toFixed(1)}, ${z.toFixed(1)}) touches a collider`).toBe(false)
    }
  })

  it('lets you walk from the spawn to every spot and to the portal', () => {
    active.def = d
    for (const [name, x, z] of [...places, ['portal', d.portal.x, d.portal.z] as [string, number, number]]) {
      const path = findPath(d.spawn.x, d.spawn.z, x, z)
      expect(path, `no path from the spawn to ${name}`).not.toBeNull()
      const [ex, ez] = path!.at(-1)!
      expect(Math.hypot(ex - x, ez - z), `the path to ${name} stops short`).toBeLessThan(1.5)
    }
  })

  it('blocks the portal posts and leaves its middle open', () => {
    const { x, z, face } = d.portal
    expect(blocked(d, x, z, 0)).toBe(false)
    const along = Math.abs(Math.sin(face)) > 0.5 ? [0, 1] : [1, 0]
    for (const s of [-1, 1]) expect(blocked(d, x + along[0] * s * 2.45, z + along[1] * s * 2.45, 0)).toBe(true)
  })

  it('names places, streets and exits, never a bank or a brand', () => {
    const labels = [...d.landmarks.map((l) => l.label), ...Object.values(d.spots).flatMap((s) => [s.label, s.blurb])].join(' | ').toUpperCase()
    for (const banned of BANNED) expect(` ${labels} `).not.toMatch(new RegExp(`[^A-Z]${banned}[^A-Z]`))
  })
})

it('connects the complete Raffles walkable floor to spawn and reaches each street boundary', () => {
  const d = getDistrict('raffles')
  const g = buildWalkGrid(d)
  const r = walkRectOf(d)
  const start = Math.floor((d.spawn.z - r.minZ) / NAV_CELL) * g.cols + Math.floor((d.spawn.x - r.minX) / NAV_CELL)
  expect(g.cells[start]).toBe(0)
  const floor = g.cells.reduce((n, occupied) => n + Number(!occupied), 0)
  const queue = [start]
  g.cells[start] = 2
  const edges = new Set<string>()
  for (let k = 0; k < queue.length; k++) {
    const x = queue[k] % g.cols
    const z = Math.floor(queue[k] / g.cols)
    if (x === 0) edges.add('west')
    if (z === 0) edges.add('north')
    if (x === g.cols - 1) edges.add('east')
    if (z === g.rows - 1) edges.add('south')
    for (const [i, j] of [
      [x - 1, z],
      [x + 1, z],
      [x, z - 1],
      [x, z + 1],
    ]) {
      if (i < 0 || i >= g.cols || j < 0 || j >= g.rows) continue
      const cell = j * g.cols + i
      if (g.cells[cell]) continue
      g.cells[cell] = 2
      queue.push(cell)
    }
  }
  expect(queue.length).toBe(floor)
  expect(edges.size).toBe(4)
  expect(Object.keys(d.spots)).toHaveLength(12)
})
