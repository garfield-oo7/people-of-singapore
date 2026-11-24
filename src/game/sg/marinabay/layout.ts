import type { Seat } from '../../sit/seat'
import { seatBlocks } from '../../sit/places'
import { BOUNDS } from '@shared/net/config'
import { portalColliders, type AABB } from '../../layout'
import { shoreField } from './shore'
import { insidePoly, sample } from '../field'
import type { Pt } from '../osm'
import { MB_OSM } from './osm.generated'

// Centre of the mapped fountain (OSM way 182819157) in local metres.
export const FOUNTAIN: Pt = [5.96, 1.86]
// OSM node 6283080658. Facing follows the rear photograph's skyline bearing.
export const CUB: Pt = [-16.56, 0.28]
export const MERLION_FACING = 0.21
export const JET_LENGTH = 13.7
export const JET_IMPACT: Pt = [
  FOUNTAIN[0] + (1.46 + JET_LENGTH) * Math.cos(MERLION_FACING),
  FOUNTAIN[1] - (1.46 + JET_LENGTH) * Math.sin(MERLION_FACING),
]
export const WATER = MB_OSM.areas.filter((a) => a.kind === 'water').map((a) => a.poly)
export const nearShore = shoreField(WATER, 110, 0.5, { reach: 14 })
export const stepZone = (x: number, z: number) => 17 - Math.hypot(x - FOUNTAIN[0], z - FOUNTAIN[1])
export const STEP_N = 4, STEP_W = 1.2, STEP_H = 0.3
export const bounds = BOUNDS.marinabay
export const park = MB_OSM.areas.find((a) => a.id === 687917300)!.poly
export const spawn = { x: -4, z: -13, face: 0.97 }
export const portal = { x: -18, z: -5, face: Math.PI / 2 }
export const kiosk = { x: 6.25, z: 32.2, yaw: -0.32 }
export const trees: Pt[] = [
  [-31, 0],
  [-31, 19],
  [-14, 25],
  [-4, 41],
  [-41, 9],
]
export const benches: Pt[] = [
  [-14, -6],
  [-1, 19],
  [-30, 14],
]
// Two granite sitting ledges on the upper promenade tread, facing the reservoir.
export const stepSeats: Seat[] = [
  { x: 6.9, z: 8.0, h: 0.30, yaw: Math.PI / 2, w: 1.2 },
  { x: 5.8, z: -5.0, h: 0.30, yaw: Math.PI / 2, w: 1.2 },
]
export const MB_SEATS: Seat[] = [
  ...benches.map(([x, z]) => ({ x, z, h: 0.545, yaw: Math.PI / 2, w: 2.4 })),
  ...stepSeats,
  ...trees.slice(0, 3).map(([x, z]) => ({ x: x + 1.73, z, h: 0.43, yaw: Math.PI / 2, w: 0.6 })),
]
export const parkSign: Pt = [6.4, -12.4]
export const waterY = -2.3
const radiusAt = (x: number, z: number) => Math.hypot(x - FOUNTAIN[0], z - FOUNTAIN[1])
export const plazaHeight = (x: number, z: number) => {
  const d = sample(nearShore, x, z)
  if (stepZone(x, z) > 0 && d >= 0 && d < STEP_W * STEP_N) return -(STEP_N - Math.floor(d / STEP_W)) * STEP_H
  const r = radiusAt(x, z)
  return r < 3.15 ? 0.48 : r < 3.68 ? 0.32 : r < 4.22 ? 0.16 : 0
}

// Match the quay to shared vertices in the park and water rings. The north quay also
// includes a bridge landing. Leave a six-metre opening there for the bridge path.
export const railSegments: [Pt, Pt][] = []
const bank = new Set(WATER.flat().map((p) => p.join(',')))
for (let i = 0; i < park.length; i++) {
  const a = park[i],
    b = park[(i + 1) % park.length]
  if (!bank.has(a.join(',')) || !bank.has(b.join(','))) continue
  if (a[0] === -36.95 && b[0] > 0) {
    railSegments.push([a, [-5.7, -20.1]], [[0.4, -22.3], b])
  } else railSegments.push([a, b])
}

const waterNear = WATER.filter((r) => r.some(([x, z]) => Math.abs(x) < 100 && Math.abs(z) < 100))
const front = MB_OSM.buildings.filter(
  (b) => b.id !== 1223168029 && b.minHeight < 2 && b.poly.some(([x, z]) => Math.abs(x) < 60 && Math.abs(z) < 60),
)
const bridge = MB_OSM.roads.find((r) => r.id === 315739150)!
function onBridge(x: number, z: number) {
  return bridge.pts.slice(1).some(([bx, bz], i) => {
    const [ax, az] = bridge.pts[i],
      dx = bx - ax,
      dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < 2.65
  })
}
export function isWater(x: number, z: number) {
  return z < -18 && onBridge(x, z) ? false : waterNear.some((r) => insidePoly(x, z, r))
}
const box = (x: number, z: number, w: number, d: number, h: number): AABB => ({
  min: [x - w / 2, -3, z - d / 2],
  max: [x + w / 2, h, z + d / 2],
})
export function colliders() {
  const out = [...portalColliders(portal.x, portal.z, portal.face)]
  // Horizontal runs of occupied 1 m cells keep curved water/building edges tight.
  for (let z = -bounds; z < bounds; z++) {
    let start: number | null = null
    for (let x = -bounds; x <= bounds; x++) {
      const blocked = x < bounds && (isWater(x + 0.5, z + 0.5) || front.some((b) => insidePoly(x + 0.5, z + 0.5, b.poly)))
      if (blocked && start === null) start = x
      if (!blocked && start !== null) {
        out.push(box((start + x) / 2, z + 0.5, x - start, 1, 3))
        start = null
      }
    }
  }
  out.push(box(...FOUNTAIN, 6.55, 4.5, 9.2), box(...CUB, 3.48, 3.48, 2.06), box(kiosk.x, kiosk.z, 4.1, 7.2, 3.7), box(...parkSign, 0.65, 3.5, 1.9))
  trees.forEach(([x, z]) => out.push(box(x, z, 0.8, 0.8, 3.5)))
  benches.forEach(([x, z]) => out.push(box(x, z, 0.85, 2.8, 0.9)))
  out.push(...seatBlocks(MB_SEATS, () => 0))
  return out
}
