import { portalColliders, type AABB } from '../../layout'
import type { Pt } from '../osm'
import { RAFFLES_OSM } from './osm.generated'

const { buildings, entrances, roads } = RAFFLES_OSM

export const pavilionIds = [106193387, 106193391]
export const parkYaw = -0.098
export function inPark(u: number, v: number): Pt {
  return [-2.5 + u * Math.cos(parkYaw) + v * Math.sin(parkYaw), v * Math.cos(parkYaw) - u * Math.sin(parkYaw)]
}
export const lawnBeds = [-9.2, 9.2]
export const plantedTrees = [-1, 1].flatMap((side) => [-43, -26, -11, 9, 28, 46, 64].map((v) => inPark(side * 14.5, v)))
export const portal = { x: -20, z: 39, face: 1.6 }
export const visualHeight = (h: number) => Math.min(h, 12) + Math.max(0, h - 12) * 0.38
export const foot = (k: string) => ['path', 'steps', 'footway', 'pedestrian', 'cycleway', 'corridor', 'crossing'].includes(k)

// The engine accepts axis-aligned solids. Slice each angled footprint in the
// playable square so the sloping shopfronts leave their five-foot ways open.
export const colliders: AABB[] = []
for (const b of buildings) {
  if (b.minHeight > 2 || pavilionIds.includes(b.id) || b.poly.every((p) => p[1] > 52) || b.poly.every((p) => p[1] < -52)) continue
  for (let z = -52; z < 52; z += 1.5) {
    const cuts = b.poly
      .flatMap(([x1, z1], i) => {
        const [x2, z2] = b.poly[(i + 1) % b.poly.length]
        const mid = z + 0.75
        return z1 > mid !== z2 > mid ? [x1 + ((x2 - x1) * (mid - z1)) / (z2 - z1)] : []
      })
      .sort((a, b) => a - b)
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      if (cuts[i] < 52 && cuts[i + 1] > -52) colliders.push({ min: [cuts[i], 0, z], max: [cuts[i + 1], visualHeight(b.height), z + 1.5] })
    }
  }
}

export const pavilions = pavilionIds.map((id, i) => {
  const p = buildings.find((b) => b.id === id)!.poly
  const center = (axis: number) => (Math.min(...p.map((v) => v[axis])) + Math.max(...p.map((v) => v[axis]))) / 2
  const x = center(0),
    z = center(1)
  const closest = entrances.reduce((best, e) => (Math.hypot(e.x - x, e.z - z) < Math.hypot(best.x - x, best.z - z) ? e : best))
  return { x, z, yaw: parkYaw + i * Math.PI, ref: closest.ref ?? '' }
})
for (const p of pavilions) colliders.push({ min: [p.x - 4.8, 0, p.z - 9.9], max: [p.x + 4.8, 6.8, p.z + 9.9] })
colliders.push(...portalColliders(portal.x, portal.z, portal.face))

/** Park coordinates (u across, v along the park) of a world point: inPark's inverse. */
const toPark = (x: number, z: number): Pt => [(x + 2.5) * Math.cos(parkYaw) - z * Math.sin(parkYaw), (x + 2.5) * Math.sin(parkYaw) + z * Math.cos(parkYaw)]
/**
 * Covered linkways from the arcade on the park's east edge to each MRT pavilion: on along the arcade's
 * line, then across the park clear of the seats and lamps, to the pavilion's flank. Each is [from, to].
 */
export const LINKWAYS: [Pt, Pt][] = pavilions.flatMap((p) => {
  const [u, v] = toPark(p.x, p.z)
  const north = v > 0
  const cross = north ? 42 : v
  return [
    [inPark(21.4, north ? 21.5 : -14.5), inPark(21.4, cross)],
    [inPark(21.4, cross), inPark(u + 4.9, cross)],
  ] as [Pt, Pt][]
})
/** The kit Linkway's posts: one row, every ~4.5 m, 0.95 m left of the centreline. */
for (const [a, b] of LINKWAYS) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const n = Math.max(1, Math.round(len / 4.5))
  const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
  for (let i = 0; i <= n; i++) {
    const x = a[0] + dx * ((i * len) / n) - dz * 0.95
    const z = a[1] + dz * ((i * len) / n) + dx * 0.95
    colliders.push({ min: [x - 0.12, 0, z - 0.12], max: [x + 0.12, 2.9, z + 0.12] })
  }
}
for (const [x, z] of plantedTrees) colliders.push({ min: [x - 0.42, 0, z - 0.42], max: [x + 0.42, 3, z + 0.42] })
colliders.push({ min: [-24.8, 0, 0], max: [-21, 3.2, 6] })

const carriageways = roads
  .filter((r) => !foot(r.kind))
  .flatMap((r) =>
    r.pts.slice(1).map(([x, z], i) => {
      const [a, b] = r.pts[i]
      return { a, b, dx: x - a, dz: z - b, r: r.width / 2 }
    }),
  )
  .filter(
    (s) =>
      Math.min(s.a, s.a + s.dx) < 52 && Math.max(s.a, s.a + s.dx) > -52 && Math.min(s.b, s.b + s.dz) < 52 && Math.max(s.b, s.b + s.dz) > -52,
  )
export function surface(x: number, z: number) {
  const u = (x + 2.5) * Math.cos(parkYaw) - z * Math.sin(parkYaw)
  const v = (x + 2.5) * Math.sin(parkYaw) + z * Math.cos(parkYaw)
  if (Math.abs(Math.abs(u) - 5.25) < 3.54 && lawnBeds.some((c) => Math.abs(v - c) < 7.5)) return 'grass'
  for (const s of carriageways) {
    const t = Math.min(1, Math.max(0, ((x - s.a) * s.dx + (z - s.b) * s.dz) / (s.dx * s.dx + s.dz * s.dz || 1)))
    if (Math.hypot(x - s.a - t * s.dx, z - s.b - t * s.dz) < s.r) return 'asphalt'
  }
  return 'pavers'
}
