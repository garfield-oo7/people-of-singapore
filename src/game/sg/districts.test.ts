import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import '../districts'
import { active, getDistrict, walkRectOf, type DistrictDef } from '../districts/active'
import type { DistrictId } from '../districts/registry'
import { buildWalkGrid, findPath, NAV_CELL } from '../nav'
import { placesIn, standOf } from '../sit/occupancy'
import { placesOf } from './places'
import { BODY_R, touches } from '../sit/places'

// What every built district promises a player: you start somewhere you can stand, every place people
// hang out is open and can be walked to, every seat is solid and can be walked up to and sat on, the
// portal lets you through its middle, and business labels come from the district map.

const BANNED = ['UOB', 'OCBC', 'HSBC', 'DBS', 'MAYBANK', 'CITIBANK', 'CIMB', 'PRUDENTIAL', 'AIA', 'SAMSUNG', 'HITACHI', 'CHEVRON']

const blocked = (d: DistrictDef, x: number, z: number, r = 0.3) =>
  d.colliders.some((b) => b.min[1] < 1.6 && b.max[1] > 0.3 && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r)

/**
 * The points 3 m out that a player's body can walk to from (x, z): a flood fill on a 10 cm lattice with the
 * player's real radius. The route grid is too coarse to thread between kopitiam tables; the player isn't.
 */
function walkOut(d: DistrictDef, x: number, z: number): [number, number][] {
  const R = 3
  const STEP = 0.1
  const near = d.colliders.filter((b) => b.max[0] > x - R - 1 && b.min[0] < x + R + 1 && b.max[2] > z - R - 1 && b.min[2] < z + R + 1)
  const n = Math.round((2 * R) / STEP) + 1
  const seen = new Uint8Array(n * n)
  const c = Math.round(R / STEP)
  const queue: [number, number][] = [[c, c]]
  const out: [number, number][] = []
  seen[c * n + c] = 1
  while (queue.length) {
    const [i, j] = queue.shift()!
    const px = x + (i - c) * STEP
    const pz = z + (j - c) * STEP
    if (Math.hypot(px - x, pz - z) >= R - STEP) {
      out.push([px, pz])
      continue
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di
      const b = j + dj
      if (a < 0 || b < 0 || a >= n || b >= n || seen[b * n + a]) continue
      seen[b * n + a] = 1
      if (!touches(near, x + (a - c) * STEP, z + (b - c) * STEP, BODY_R)) queue.push([a, b])
    }
  }
  return out
}

describe.each(['tanjongpagar', 'raffles', 'marinabay'] as DistrictId[])('%s', (id) => {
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

  it('has seats, every one solid, at a height you sit at', () => {
    active.def = d
    expect(placesIn(d).length).toBeGreaterThan(0)
    for (const p of placesIn(d)) {
      const at = `the place at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`
      expect(blocked(d, p.x, p.z, 0), `${at} can be walked through`).toBe(true)
      expect(p.h, `${at} is ${p.h.toFixed(2)} m up`).toBeGreaterThan(0.1)
      expect(p.h, `${at} is ${p.h.toFixed(2)} m up`).toBeLessThan(1)
    }
  })

  it('lets you walk up to every place to sit, from the spawn', () => {
    active.def = d
    for (const p of placesIn(d)) {
      const at = `the place at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`
      const stand = standOf(p)
      expect(stand, `${at} has nowhere clear to stand up to`).not.toBeNull()
      const [x, z] = stand!
      expect(inside(x, z), `${at}: its stand point is outside the square`).toBe(true)
      const out = walkOut(d, x, z)
      expect(out.length, `${at} is boxed in: you can't walk 3 m away from where you'd stand`).toBeGreaterThan(0)
      // the open ground round it joins the street: some way out is on the route grid from the spawn
      const joined = out
        .filter((_, i) => i % Math.ceil(out.length / 16) === 0)
        .some(([ox, oz]) => {
          const end = findPath(d.spawn.x, d.spawn.z, ox, oz)?.at(-1)
          return !!end && Math.hypot(end[0] - ox, end[1] - oz) < 1
        })
      expect(joined, `no way from the spawn to ${at}`).toBe(true)
    }
  })

  it('blocks the portal posts and leaves its middle open', () => {
    const { x, z, face } = d.portal
    expect(blocked(d, x, z, 0)).toBe(false)
    const along = Math.abs(Math.sin(face)) > 0.5 ? [0, 1] : [1, 0]
    for (const s of [-1, 1]) expect(blocked(d, x + along[0] * s * 2.45, z + along[1] * s * 2.45, 0)).toBe(true)
  })

  it('only uses brand labels that match a district place', () => {
    const mapped = new Set(placesOf(id).map(p => p.name.toUpperCase()))
    const labels = [...d.landmarks.map((l) => l.label), ...Object.values(d.spots).flatMap((s) => [s.label, s.blurb])].map(s => s.toUpperCase()).filter(s => !mapped.has(s)).join(' | ')
    for (const banned of BANNED) expect(` ${labels} `).not.toMatch(new RegExp(`[^A-Z]${banned}[^A-Z]`))
  })
})

it('connects the complete Raffles walkable floor to spawn and reaches each street boundary', () => {
  const d = getDistrict('raffles')
  const g = buildWalkGrid(d)
  const r = walkRectOf(d)
  const start = Math.floor((d.spawn.z - r.minZ) / NAV_CELL) * g.cols + Math.floor((d.spawn.x - r.minX) / NAV_CELL)
  expect(g.cells[start]).toBe(0)
  // Raffles has no closed pockets. Include isolated open floor in the expected flood count.
  const floor = g.cells.reduce((n, occupied, i) => {
    const x = Math.min(r.maxX, r.minX + (i % g.cols + .5) * NAV_CELL)
    const z = Math.min(r.maxZ, r.minZ + (Math.floor(i/g.cols) + .5) * NAV_CELL)
    return n + Number(!d.closedToTravel?.(x,z) && occupied !== 1)
  }, 0)
  const queue = [start]
  g.cells[start] = 2
  const edges = new Set<string>()
  for (let k = 0; k < queue.length; k++) {
    const x = queue[k] % g.cols
    const z = Math.floor(queue[k] / g.cols)
    if (Math.abs(r.minX + (x+.5)*NAV_CELL + 130)<.75) edges.add('west')
    if (Math.abs(r.minZ + (z+.5)*NAV_CELL + 90)<.75) edges.add('north')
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

// The Arcade, OFC and Sands detail is visual. Any change to these grids means a building edit moved walkable ground.
// Raffles changed once on purpose: OFC's plaza canopy is overhead, which opened 9 cells of covered plaza at the walk edge.
it.each([
  ['raffles', 'abd305103eae91baa7d4835893e75dc70aaa64e119b6c19b29fd69414bbc8676'],
  ['tanjongpagar', '7a2aecf0c1193345016d2f4502129d60eaf94fc2329c25ec0022f2fb279cf3f4'],
] as const)('keeps the %s walking grid', async (id, hash) => {
  const { createHash } = await import('node:crypto')
  expect(createHash('sha256').update(buildWalkGrid(getDistrict(id)).cells).digest('hex')).toBe(hash)
})

it("walks from spawn into OFC's covered plaza at the Raffles walk edge", () => {
  const d = getDistrict('raffles')
  active.def = d
  const end = findPath(d.spawn.x, d.spawn.z, 15.1, 78.4)?.at(-1)
  expect(end && Math.hypot(end[0] - 15.1, end[1] - 78.4)).toBeLessThan(0.6)
})
