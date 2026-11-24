import type { Seat } from '../../sit/seat'
import { seatBlocks } from '../../sit/places'
import { BOUNDS, WALK_RECT } from '@shared/net/config'
import { portalColliders, type AABB } from '../../layout'
import { shoreField } from './shore'
import { insidePoly, sample } from '../field'
import type { Pt } from '../osm'
import { MB_PLACES } from './places.generated'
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
export const nearHalf = Math.max(...Object.values(WALK_RECT.marinabay).map(Math.abs)) + 5
export const nearShore = shoreField(WATER, nearHalf, 0.5, { reach: 14 })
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
  const r = radiusAt(x, z)
  if (r < 5) return 0.48
  if (driveDeckAt(x, z)) return approachHeight(z)
  const d = sample(nearShore, x, z)
  if (stepZone(x, z) > 0 && d >= 0 && d < STEP_W * STEP_N) return -(STEP_N - Math.floor(d / STEP_W)) * STEP_H
  return 0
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
  } else if (a[0] === 8.55 && b[0] === 11.96) {
    // Return both railing ends into the granite drum.
    railSegments.push([a, [10.35, -0.9]], [[10.5, 4.4], b])
  } else railSegments.push([a, b])
}

export const jubilee = [315739150, 688879268, 688879267, 1160850806].flatMap((id, i) =>
  MB_OSM.roads.find(r => r.id === id)!.pts.slice(i ? 1 : 0))
export const driveWalks = [164881354, 256505618].map(id => MB_OSM.roads.find(r => r.id === id)!.pts)
export const approachHeight = (z: number) => Math.max(0, Math.min(4, (12 - z) / 6))
function pathDistance(x: number, z: number, path: Pt[]) {
  let distance = Infinity
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], dx = path[i][0] - ax, dz = path[i][1] - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    distance = Math.min(distance, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return distance
}
const driveDeckAt = (x: number, z: number) => driveWalks.some(w => pathDistance(x, z, w) < 1.82)
const {minX, maxX, minZ, maxZ} = WALK_RECT.marinabay
const front = MB_OSM.buildings.filter(b => b.id !== 1223168029 && b.minHeight < 2 &&
  Math.max(...b.poly.map(p => p[0])) >= minX && Math.min(...b.poly.map(p => p[0])) <= maxX &&
  Math.max(...b.poly.map(p => p[1])) >= minZ && Math.min(...b.poly.map(p => p[1])) <= maxZ)
export function isWater(x: number, z: number) {
  if (sample(nearShore, x, z) > 0.45) return false
  return pathDistance(x, z, jubilee) > 2.5 && !driveDeckAt(x, z)
}
const box = (x: number, z: number, w: number, d: number, h: number): AABB => ({
  min: [x - w / 2, -3, z - d / 2],
  max: [x + w / 2, h, z + d / 2],
})
// The long, bay-facing edges of One Fullerton's mapped units. Space each unit's
// mapped occupants along its fascia in the same order as their points of interest.
export const shopfronts = [[407926390, 6], [407926356, 1], [407926374, 5], [407926371, 4]].flatMap(([id, side]) => {
  const b = MB_OSM.buildings.find(b => b.id === id)!
  const a = b.poly[side], end = b.poly[(side + 1) % b.poly.length]
  const dx = end[0] - a[0], dz = end[1] - a[1], length = Math.hypot(dx, dz)
  const nx = dz / length, nz = -dx / length
  const tenants = MB_PLACES.places.filter(p => /^(amenity=(restaurant|cafe|fast_food|bar|pub|ice_cream)|shop=)/.test(p.cls) && insidePoly(p.x, p.z, b.poly))
    .sort((p, q) => (p.x-q.x)*dx + (p.z-q.z)*dz)
  return tenants.map((p, i) => {
    const t = (i + 0.5) / tenants.length
    return { name: p.name, x: a[0] + dx*t + nx*0.24, z: a[1] + dz*t + nz*0.24, yaw: Math.atan2(nx,nz), w: Math.min(4.8, length / tenants.length - 0.4) }
  })
})

export function colliders() {
  const out = [...portalColliders(portal.x, portal.z, portal.face)]
  // Half-metre sampling keeps a continuous corridor on the two narrow bridge sidewalks.
  const cell = 0.5
  // Horizontal runs of occupied cells keep curved water/building edges tight.
  for (let z = minZ; z < maxZ; z += cell) {
    let start: number | null = null
    for (let x = minX; x <= maxX; x += cell) {
      const blocked = x < maxX && (isWater(x + cell / 2, z + cell / 2) || front.some((b) => insidePoly(x + cell / 2, z + cell / 2, b.poly)))
      if (blocked && start === null) start = x
      if (!blocked && start !== null) {
        out.push(box((start + x) / 2, z + cell / 2, x - start, cell, 7))
        start = null
      }
    }
  }
  // Walkable deck ends stay open. Narrow upright blocks follow the rails while
  // leaving room to walk beneath the elevated approach on dry ground.
  for (const [path, half, elevated] of [
    [jubilee, 3.05, false], ...driveWalks.map(path => [path, 2.15, true] as const),
  ] as const) {
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz)
      const count = Math.ceil(len / 0.8)
      for (let j = 0; j < count; j++) for (const side of [-1, 1]) {
        const t = (j + 0.5) / count
        const x = ax + dx*t + side*half*dz/len, z = az + dz*t - side*half*dx/len
        if (x < minX - 1 || x > maxX + 1 || z < minZ - 1 || z > maxZ + 1) continue
        const y = elevated ? approachHeight(z) : 0
        out.push({min: [x-0.42,y-0.05,z-0.42], max: [x+0.42,y+1.12,z+0.42]})
      }
    }
  }
  out.push(box(...FOUNTAIN, 6.55, 4.5, 9.2), box(...CUB, 3.48, 3.48, 2.06), box(kiosk.x, kiosk.z, 4.1, 7.2, 3.7), box(...parkSign, 0.65, 3.5, 1.9))
  trees.forEach(([x, z]) => out.push(box(x, z, 0.8, 0.8, 3.5)))
  benches.forEach(([x, z]) => out.push(box(x, z, 0.85, 2.8, 0.9)))
  out.push(...seatBlocks(MB_SEATS, () => 0))
  return out
}
