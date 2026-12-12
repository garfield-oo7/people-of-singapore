import { concourseAt, piers, quaySolids } from '../../../../shared/net/boatQuay'
import { chuliaPodium, ofcPlaza } from './overrides'
import { kerbRuns, roadOffset, streetLamps, streetSignals, streetTrees } from './streets'
import { WALK_RECT } from '../../../../shared/net/config'
import { portalColliders, type AABB } from '../../layout'
import type { Seat } from '../../sit/seat'
import type { Pt } from '../osm'
import { podiumCornerOverrides, towerOverrides, towerPartBase } from './overrides'
import { footprintColliders } from '../../traffic/footprint'
import { RAFFLES_OSM } from './osm.generated'

export const windowRect = WALK_RECT.raffles
const { minX, maxX, minZ, maxZ } = windowRect
const { entrances, roads } = RAFFLES_OSM
export const buildings = RAFFLES_OSM.buildings.map((building) => {
  const minHeight = towerPartBase[building.id]
  if (minHeight !== undefined) return { ...building, minHeight }
  const corner = podiumCornerOverrides[building.id]
  if (!corner) return building
  const poly = building.poly.flatMap((p) => (p[0] === corner.vertex[0] && p[1] === corner.vertex[1] ? corner.replacement : [p]))
  return { ...building, poly }
})

export const pavilionIds = [106193387, 106193391]
export const parkYaw = -0.098
export function inPark(u: number, v: number): Pt {
  return [-2.5 + u * Math.cos(parkYaw) + v * Math.sin(parkYaw), v * Math.cos(parkYaw) - u * Math.sin(parkYaw)]
}
// R1, R2, R4 and the overhead R6: leave a cross-path between panels and
// widen the axial approach into a paved apron at each pavilion entrance.
export const lawnBeds = [-1, 1].flatMap((side) =>
  [-1, 1].flatMap((end) => [
    { u: side * 8.15, v: end * 10.5, width: 12.3, length: 17 },
    { u: side * 10.25, v: end * 32, width: 8.1, length: 25 },
  ]),
)
// R4/R8 and the NParks tree map show a denser east lawn, with smaller trees near the cross-path.
export const plantedTrees = [
  [12, -35],
  [-10, -10],
  [-12, 15],
  [-10, 39],
  [12, -11],
  [8, -5],
  [5, 10],
  [12, 9],
  [12, 27],
].map(([u, v]) => inPark(u, v))
export const RAFFLES_SEATS: Seat[] = lawnBeds.map(({ u, v, width, length }) => {
  // Between entrances people sit facing the axial path. Beside the solid
  // station walls they face the outer promenade across the lawn edge.
  const facing = Math.abs(v) > 20 ? Math.sign(u) : -Math.sign(u)
  // End the southwest wall before the travel gate and its stone pillars.
  const w = u < 0 && v > 20 ? 13.5 : length
  const [x, z] = inPark(u + (facing * width) / 2, v - (length - w) / 2)
  // the cap's top is 0.51 m up, on 0.1 m paving (Seat.h is above the ground)
  return { x, z, h: 0.41, yaw: parkYaw + (facing * Math.PI) / 2, w }
})
export const portal = { x: -20, z: 39, face: 1.6 }
export const foot = (k: string) => ['path', 'steps', 'footway', 'pedestrian', 'cycleway', 'corridor', 'crossing'].includes(k)

// The tower starts 16 m above the park. Its recessed rotunda and piers
// occupy the otherwise open space beneath the curved end (R7 and R13).
const porticoTower = buildings.find((b) => b.id === 106193388)!
const porticoCenter = (axis: number) => porticoTower.poly.reduce((sum, p) => sum + p[axis], 0) / porticoTower.poly.length
const lobbyX = porticoCenter(0),
  lobbyZ = porticoCenter(1)
export const lobbyOutline: Pt[] = porticoTower.poly.map(([x, z]) => [lobbyX + (x - lobbyX) * 0.83, lobbyZ + (z - lobbyZ) * 0.83])
export const porticoColumns = porticoTower.poly.filter(([x]) => x < 32)

// Include the shoulder offset and the running camera arm beyond the walking limit.
const cameraBuffer = 6
const stripDepth = 0.75
export const colliders: AABB[] = quaySolids.map((b, i) => ({
  min: [b.minX, 0, b.minZ],
  max: [b.maxX, i <= piers.length ? chuliaPodium.height : 1.1, b.maxZ],
}))
for (const b of [...buildings, { ...porticoTower, poly: lobbyOutline, minHeight: 0, height: porticoTower.minHeight }]) {
  // OFC's plaza canopy is overhead: the plaza under it is open ground.
  if (b.id === chuliaPodium.id || b.id === ofcPlaza.roof || b.minHeight > 2 || pavilionIds.includes(b.id)) continue
  const rings = [b.poly, ...(b.holes ?? [])]
  const zs = b.poly.map((p) => p[1])
  const from = Math.max(minZ - cameraBuffer, Math.min(...zs))
  const to = Math.min(maxZ + cameraBuffer, Math.max(...zs))
  if (from >= to || b.poly.every(([x]) => x < minX - cameraBuffer) || b.poly.every(([x]) => x > maxX + cameraBuffer)) continue
  const edges = rings.flatMap((ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]] as const))
  // Split at every vertex so the order of the intersecting edges is constant
  // within each strip. Enclose both ends to keep acute corners solid.
  const breaks = new Set([from, to])
  for (let z = from + stripDepth; z < to; z += stripDepth) breaks.add(z)
  for (const [[, z]] of edges) if (z > from && z < to) breaks.add(z)
  const rows = [...breaks].sort((a, b) => a - b)
  for (let j = 1; j < rows.length; j++) {
    const z0 = rows[j - 1], z1 = rows[j], mid = (z0 + z1) / 2
    const cuts = edges.flatMap(([[ax, az], [bx, bz]]) => {
      if ((az > mid) === (bz > mid)) return []
      const slope = (bx - ax) / (bz - az)
      return [{ lo: ax + (z0 - az) * slope, hi: ax + (z1 - az) * slope }]
    }).sort((a, b) => (a.lo + a.hi) - (b.lo + b.hi))
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const left = Math.min(cuts[i].lo, cuts[i].hi), right = Math.max(cuts[i + 1].lo, cuts[i + 1].hi)
      if (left < maxX + cameraBuffer && right > minX - cameraBuffer)
        colliders.push({ min: [left, 0, z0], max: [right, towerOverrides[b.id]?.height ?? b.height, z1] })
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

// Slice the rotated seat into metre-wide boxes to keep its approach walkable.
for (const seat of RAFFLES_SEATS) {
  const count = Math.ceil(seat.w)
  const step = seat.w / count
  for (let i = 0; i < count; i++) {
    const along = (i + 0.5) * step - seat.w / 2
    const x = seat.x + Math.sin(parkYaw) * along
    const z = seat.z + Math.cos(parkYaw) * along
    const dx = Math.cos(parkYaw) * 0.25 + (Math.abs(Math.sin(parkYaw)) * step) / 2
    const dz = Math.abs(Math.sin(parkYaw)) * 0.25 + (Math.cos(parkYaw) * step) / 2
    colliders.push({ min: [x - dx, 0, z - dz], max: [x + dx, 0.1 + seat.h, z + dz] })
  }
}
for (const [x, z] of [...streetSignals, ...streetLamps]) colliders.push({ min: [x-.14,0,z-.14], max: [x+.14,3.9,z+.14] })
for (const [x, z] of [...plantedTrees,...streetTrees]) colliders.push({ min: [x - 0.42, 0, z - 0.42], max: [x + 0.42, 3, z + 0.42] })
export const bronzePlinth = { x: -9, z: 2, yaw: 0.6, width: 1.4 }
const { x: bronzeX, z: bronzeZ, yaw, width } = bronzePlinth
const extent = width * (Math.abs(Math.sin(yaw)) + Math.abs(Math.cos(yaw))) / 2
colliders.push({ min: [bronzeX - extent, 0, bronzeZ - extent], max: [bronzeX + extent, 2.6, bronzeZ + extent] })

for (const [x, z] of porticoColumns) colliders.push({ min: [x - 0.24, 0, z - 0.24], max: [x + 0.24, 16, z + 0.24] })
colliders.push({ min: [7.94, 0, -23.8], max: [9.46, 1.24, -23] })

// The riverfront canopy uses the mapped trunks as well as the planted park trees.
for (const { x, z } of RAFFLES_OSM.trees) {
  if (x < minX - 6 || x > maxX + 6 || z < minZ - 6 || z > maxZ + 6) continue
  colliders.push({ min: [x - 0.42, 0, z - 0.42], max: [x + 0.42, 3.6, z + 0.42] })
}

export const progress = { x: -3.7, z: -58.8, radius: 3.25, drum: 1, bronze: 7.5 }
const rim = Array.from({ length: 64 }, (_, i): Pt => {
  const a = (i * Math.PI) / 32
  return [progress.x + progress.radius * Math.cos(a), progress.z + progress.radius * Math.sin(a)]
})
colliders.push(...footprintColliders(rim, 0, progress.drum + progress.bronze))

const carriageways = roads
  .filter((r) => !foot(r.kind))
  .flatMap((r) =>
    r.pts.slice(1).map(([x, z], i) => {
      const [a, b] = r.pts[i]
      return { a, b, dx: x - a, dz: z - b, r: r.width / 2 }
    }),
  )
  .filter((s) => Math.min(s.a, s.a + s.dx) < maxX + s.r && Math.max(s.a, s.a + s.dx) > minX - s.r && Math.min(s.b, s.b + s.dz) < maxZ + s.r && Math.max(s.b, s.b + s.dz) > minZ - s.r)
export function surface(x: number, z: number) {
  if (z <= -90 && z >= -151 && concourseAt(x,z) !== null) return 'pavers'
  const u = (x + 2.5) * Math.cos(parkYaw) - z * Math.sin(parkYaw)
  const v = (x + 2.5) * Math.sin(parkYaw) + z * Math.cos(parkYaw)
  if (lawnBeds.some((b) => Math.abs(u - b.u) < b.width / 2 && Math.abs(v - b.v) < b.length / 2)) return 'grass'
  for (const s of carriageways) {
    const t = Math.min(1, Math.max(0, ((x - s.a) * s.dx + (z - s.b) * s.dz) / (s.dx * s.dx + s.dz * s.dz || 1)))
    if (Math.hypot(x - s.a - t * s.dx, z - s.b - t * s.dz) < s.r) return 'asphalt'
  }
  return 'pavers'
}

export function ground(x: number, z: number) {
  if (z <= -90 && z >= -151) {
    const y = concourseAt(x,z)
    if (y !== null) return y
  }
  if (Math.hypot(x - portal.x, z - portal.z) < 3.4) return 0.28
  const offset = kerbRuns.reduce((closest, run) => Math.min(closest, roadOffset(run,x,z)), Infinity)
  if (offset < 0) return 0.07
  return offset < 2.25 ? 0.15 : 0.1
}
