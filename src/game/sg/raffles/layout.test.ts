import { describe, expect, it } from 'vitest'
import { progress, bronzePlinth, buildings, colliders, ground, RAFFLES_SEATS } from './layout'

describe('Raffles Place seat walls', () => {
  it('supports every sitting position across each wall and leaves room to approach from the path', () => {
    expect(RAFFLES_SEATS.length).toBeGreaterThan(0)
    for (const seat of RAFFLES_SEATS) {
      // Seat.h is above the ground: the park's paving is 0.1 m up
      const top = 0.1 + seat.h
      const slots = Math.floor(seat.w / 0.6)
      for (let i = 0; i < slots; i++) {
        const along = (i + 0.5) * (seat.w / slots) - seat.w / 2
        const x = seat.x + Math.cos(seat.yaw) * along
        const z = seat.z - Math.sin(seat.yaw) * along
        const covers = (px: number, pz: number, height: number) =>
          colliders.some((b) => px >= b.min[0] && px <= b.max[0] && pz >= b.min[2] && pz <= b.max[2] && height >= b.min[1] && height <= b.max[1])
        const obstructsBody = colliders.some(({ min, max }) => {
          if (max[1] <= top || min[1] > top + 1.3) return false
          const dx = Math.max(min[0] - x, 0, x - max[0])
          const dz = Math.max(min[2] - z, 0, z - max[2])
          return Math.hypot(dx, dz) < 0.38
        })
        expect(covers(x, z, top)).toBe(true)
        expect(obstructsBody).toBe(false)
        expect(covers(x + Math.sin(seat.yaw) * 0.8, z + Math.cos(seat.yaw) * 0.8, 0.35)).toBe(false)
      }
    }
  })
})

it('leaves the ground-floor approach open beside the curved portico and stops at the recessed glass', () => {
  const blocked = (x: number) => colliders.some((b) => x >= b.min[0] && x <= b.max[0] && 12 >= b.min[2] && 12 <= b.max[2] && b.max[1] >= 2)
  expect(blocked(23)).toBe(false)
  expect(blocked(28)).toBe(true)
})

it('joins the two visible stages of the northeast office tower', () => {
  const lower = buildings.find((part) => part.id === 580002798)!
  const upper = buildings.find((part) => part.id === 580002800)!
  expect(upper.minHeight).toBe(lower.height)
})

it('starts Singapore Land Tower at its podium roof', () => {
  const tower = buildings.find((part) => part.id === 46595418)!
  const podium = buildings.find((part) => part.id === 939684168)!
  expect(tower.minHeight).toBe(podium.height)
})

it('blocks all four corners of the rotated sculpture plinth', () => {
  const { x, z, width, yaw } = bronzePlinth
  for (const dx of [-width / 2, width / 2]) {
    for (const dz of [-width / 2, width / 2]) {
      const px = x + dx * Math.cos(yaw) + dz * Math.sin(yaw)
      const pz = z - dx * Math.sin(yaw) + dz * Math.cos(yaw)
      expect(colliders.some(({ min, max }) => px >= min[0] && px <= max[0] && pz >= min[2] && pz <= max[2] && max[1] >= 1)).toBe(true)
    }
  }
})

it('blocks the tapered corner of the tower on the Battery Road approach', () => {
  const tower = buildings.find((b) => b.id === 325793773)!
  const corner = tower.poly.reduce((tip, p) => p[0] > tip[0] ? p : tip)
  const covered = (x: number, z: number) => colliders.some(({ min, max }) =>
    x >= min[0] - 1e-8 && x <= max[0] + 1e-8 && z >= min[2] - 1e-8 && z <= max[2] + 1e-8 && max[1] > 2)
  expect(covered(...corner)).toBe(true)
  expect(covered(-24.56, -60.76)).toBe(true)
  expect(covered(-23.96, -60.06)).toBe(false)
})

it('keeps remote feet on the concourse after their position rounds to centimetres', () => {
  // At this section, the west edge is x=-119.67795. The wire rounds the point outward.
  expect(ground(-119.68, -110.8)).toBeCloseTo(0.83)
})

describe("The Arcade's park entrance", () => {
  it('opens on a mapped edge of its part, carries no shop bay and stays inside the solid part', async () => {
    const { arcadeEntrance, isArcadeFront } = await import('./overrides')
    const { shopUnits } = await import('./shopLayout')
    const part = buildings.find((b) => b.id === arcadeEntrance.id)!
    const edges = part.poly.map((p, i) => [p, part.poly[(i + 1) % part.poly.length]] as const)
    expect(edges.filter(([a, b]) => isArcadeFront(a, b))).toHaveLength(1)
    const [[ax, az], [bx, bz]] = arcadeEntrance.edge
    const len = Math.hypot(bx - ax, bz - az)
    const offEdge = ([x, z]: readonly number[]) => Math.abs(((x - ax) * (bz - az) - (z - az) * (bx - ax)) / len)
    const onFront = shopUnits.filter((u) => offEdge([(u.a[0] + u.b[0]) / 2, (u.a[1] + u.b[1]) / 2]) < 0.1)
    expect(shopUnits.some((u) => u.key.startsWith(`${arcadeEntrance.id}/`))).toBe(true)
    expect(onFront).toHaveLength(0)
    // The recess is drawn behind the wall, so the doorway's centre at full depth is still inside a collider.
    const inward = [(bz - az) / len, -(bx - ax) / len]
    const x = (ax + bx) / 2 + inward[0] * arcadeEntrance.depth, z = (az + bz) / 2 + inward[1] * arcadeEntrance.depth
    expect(colliders.some((b) => x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2] && b.min[1] <= 1)).toBe(true)
  })
})

describe("Ocean Financial Centre's canopy columns", () => {
  it('stand under the canopy, clear of the tower', async () => {
    const { ofcPlaza } = await import('./overrides')
    const { ofcColumns } = await import('./streetMesh')
    const inside = ([x, z]: readonly number[], poly: readonly (readonly number[])[]) => {
      let hit = false
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
        if (poly[i][1] > z !== poly[j][1] > z && x < ((poly[j][0] - poly[i][0]) * (z - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) hit = !hit
      return hit
    }
    const roof = buildings.find((b) => b.id === ofcPlaza.roof)!.poly
    const tower = buildings.find((b) => b.id === 1566589608)!.poly
    const columns = ofcColumns(roof)
    expect(columns).toHaveLength(ofcPlaza.columns.length)
    for (const c of columns) {
      expect(inside(c, roof)).toBe(true)
      expect(inside(c, tower)).toBe(false)
    }
  })
})

it('blocks the Boat Quay trunk and keeps the diagonal approach to the circular monument open', () => {
  const solid = (x: number, z: number) => colliders.some(({ min, max }) =>
    x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2] && max[1] > 1)
  expect(solid(-111.57, -165.11)).toBe(true)
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16
    const at = (r: number) => solid(progress.x + Math.cos(a) * r, progress.z + Math.sin(a) * r)
    expect(at(progress.radius - 0.02)).toBe(true)
    expect(at(progress.radius + 0.27)).toBe(false)
  }
})
