import type { Seat } from '../../sit/seat'
import { seatBlocks } from '../../sit/places'
import { BOUNDS, WALK_RECT } from '@shared/net/config'
import { portalColliders, type AABB } from '../../layout'
import { shoreField } from './shore'
import { pathBounds, insidePoly, sample } from '../field'
import type { Pt } from '../osm'
import { MB_OSM } from './osm.generated'
import { marinaAreas } from './mappedAreas'
import { footprintColliders } from '../../traffic/footprint'
import { BRIDGE_WAYS, DRIVE_WAYS, DECK_DEPTH, driveDeckSections, driveHeight, roadGradePoints } from './roadGrade'
import { fullertonAprons } from './frontageLayout'
import { pathEdges } from '../build'
import { diningApproachHeight, diningFootprints, rampRails, shakeReturn } from './terraceLayout'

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
export const WATER = marinaAreas.filter((a) => a.kind === 'water').map((a) => a.poly)
export const nearHalf = Math.max(...Object.values(WALK_RECT.marinabay).map(Math.abs)) + 5
export const NEAR_SHORE_REACH = 14
export const nearShore = shoreField(WATER, nearHalf, 0.5, { reach: NEAR_SHORE_REACH })
export const STEP_RADIUS = 17
export const stepZone = (x: number, z: number) => STEP_RADIUS - Math.hypot(x - FOUNTAIN[0], z - FOUNTAIN[1])
export const STEP_N = 4, STEP_W = 1.2, STEP_H = 0.3
export const bounds = BOUNDS.marinabay
export const park = marinaAreas.find((a) => a.id === 687917300)!.poly
export const spawn = { x: -4, z: -13, face: 0.97 }
export const portal = { x: -18, z: -5, face: Math.PI / 2 }
export const kiosk = { x: 6.25, z: 32.2, yaw: -0.32, width: 3.75, length: 8.4, height: 2.62 }
const kioskFootprint = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([side, end]): Pt => {
  const x = side * kiosk.width / 2, z = end * kiosk.length / 2
  const c = Math.cos(kiosk.yaw), s = Math.sin(kiosk.yaw)
  return [kiosk.x + x * c + z * s, kiosk.z - x * s + z * c]
})
export const planterRim = { radius: 1.85, height: 0.43, segments: 20 }
export const parkLamps: Pt[] = [[-16, -12], [5, -14], [27, -23], [15, 21], [-5, 38], [-29, 23]]
export const trees: Pt[] = [
  [-31, 0],
  [-31, 19],
  [-14, 25],
  [-4, 41],
  [-37.5, 9],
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
const benchAndLedgeSeats: Seat[] = [
  ...benches.map(([x, z]) => ({ x, z, h: 0.545, yaw: Math.PI / 2, w: 2.4 })),
  ...stepSeats,
]
export const MB_SEATS: Seat[] = [
  ...benchAndLedgeSeats,
  ...trees.slice(0, 3).map(([x, z]) => ({ x: x + 1.73, z, h: 0.43, yaw: Math.PI / 2, w: 0.6 })),
]
export const parkSign: Pt = [6.4, -12.4]
export const waterY = -2.3
const radiusAt = (x: number, z: number) => Math.hypot(x - FOUNTAIN[0], z - FOUNTAIN[1])
export const plazaHeight = (x: number, z: number, feet?: number) => {
  const r = radiusAt(x, z)
  if (r < 5) return 0.48
  if (insidePoly(x, z, jubileeFootprint)) return jubileeHeight(z)
  if (deckAt(x, z, feet) >= 0) return approachHeight(z)
  for (const apron of fullertonAprons) {
    for (const tread of apron.treads) if (insidePoly(x, z, tread.ring)) return tread.height
  }
  const d = sample(nearShore, x, z)
  if (stepZone(x, z) > 0 && d >= 0 && d < STEP_W * STEP_N) return -(STEP_N - Math.floor(d / STEP_W)) * STEP_H
  return diningApproachHeight(x, z)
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
// Esplanade's river edge, with a clear opening at the Jubilee deck.
railSegments.push(
  [[-0.09, -233.62], [17.86, -228.64]],
  [[17.86, -228.64], [30.9, -229.57]],
  [[39.2, -230.16], [61.78, -231.76]],
  [[61.78, -231.76], [142.02, -228.91]],
)

const jubileeCentreline = [395113918, 315739150, 688879268, 688879267, 1160850806].flatMap((id, i) =>
  MB_OSM.roads.find(r => r.id === id)!.pts.slice(i ? 1 : 0))
export const jubileeHalfWidth = 3.05
const jubileeStart = jubileeCentreline[0][1]
const jubileeEnd = jubileeCentreline.at(-1)![1]
export const jubilee = jubileeCentreline.flatMap((point, i): Pt[] => {
  const next = jubileeCentreline[i + 1]
  if (!next) return [point]
  const count = Math.ceil(Math.hypot(next[0] - point[0], next[1] - point[1]) / 7)
  return Array.from({ length: count }, (_, j): Pt => [
    point[0] + (next[0] - point[0]) * j / count,
    point[1] + (next[1] - point[1]) * j / count,
  ])
})

// Visual estimate from the bridge's curved elevation. Both ends meet the quay.
export function jubileeHeight(z: number) {
  const t = Math.max(0, Math.min(1, (z - jubileeStart) / (jubileeEnd - jubileeStart)))
  return 0.035 + 3.5 * 4 * t * (1 - t)
}

const jubileeEdges = pathEdges(jubilee, jubileeHalfWidth)
export const jubileeFootprint = [...jubileeEdges.map(e => e[0]), ...jubileeEdges.map(e => e[1]).reverse()]
export const driveWalks = [164881354, 256505618].map(id => roadGradePoints(MB_OSM.roads.find(r => r.id === id)!.pts))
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
function within(bounds: ReturnType<typeof pathBounds>, x: number, z: number) {
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ
}

// Include the original 2.5 m distance and a roundoff margin at the projection endpoints.
const jubileeBounds = pathBounds(jubilee, 2.5 + 1e-9)
const driveDeckFootprints = driveWalks.map(path => {
  const edges = pathEdges(path, 1.82)
  const ring = [...edges.map(e => e[0]), ...edges.map(e => e[1]).reverse()]
  return { ring, bounds: pathBounds(ring) }
})
// The west way is digitised towards its ramp. Routing follows each deck from the toe.
export const footbridges = {
  paths: [driveWalks[0], driveWalks[1].slice().reverse()],
  deckAt,
  lowerClosed(x: number, z: number) {
    if (!driveDeckAt(x, z)) return false
    const height = approachHeight(z)
    return sample(nearShore, x, z) <= 0.45 || (height > 0.6 && height - 0.16 < 2.3)
  },
}

function deckAt(x: number, z: number, feet?: number) {
  // The west toe starts 0.45 m above the pavement. A walking step can mount it.
  if (feet !== undefined && approachHeight(z) - feet > 0.6) return -1
  return driveDeckFootprints.findIndex(deck => within(deck.bounds, x, z) && insidePoly(x, z, deck.ring))
}
const driveDeckAt = (x: number, z: number) => deckAt(x, z) >= 0
const {minX, maxX, minZ, maxZ} = WALK_RECT.marinabay
const front = MB_OSM.buildings
  .filter(b => b.id !== 1223168029 && b.minHeight < 2)
  .map(building => {
    const xs = building.poly.map(p => p[0])
    const zs = building.poly.map(p => p[1])
    return { building, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...zs), bottom: Math.max(...zs) }
  })
  .filter(b => b.right >= minX && b.left <= maxX && b.bottom >= minZ && b.top <= maxZ)
export function isWater(x: number, z: number) {
  if (sample(nearShore, x, z) > 0.45) return false
  return (!within(jubileeBounds, x, z) || pathDistance(x, z, jubilee) > 2.5) && !driveDeckAt(x, z)
}
const box = (x: number, z: number, w: number, d: number, h: number): AABB => ({
  min: [x - w / 2, -3, z - d / 2],
  max: [x + w / 2, h, z + d / 2],
})
/** Camera rays hit the underside of a deck even when a walker fits beneath it. */
export function cameraObstacles() {
  const out: AABB[] = []
  function slab(ring: Pt[], depth: number, height: (z: number) => number) {
    for (const b of footprintColliders(ring, 0, 0)) {
      const z = (b.min[2] + b.max[2]) / 2
      // Only the landings have a lower walkway.
      if (z < -60 && z > -210) continue
      const top = height(z)
      if (top < 2.3) continue
      b.min[1] = top - depth
      b.max[1] = top
      out.push(b)
    }
  }
  for (const { id, pts, width } of MB_OSM.roads) {
    if (!DRIVE_WAYS.has(id)) continue
    for (const { ring, solid } of driveDeckSections(pts, BRIDGE_WAYS.has(id) ? Math.max(6, width) : width)) {
      if (!solid) slab(ring, DECK_DEPTH, driveHeight)
    }
  }
  for (const path of driveWalks) {
    const edges = pathEdges(path, 2.15)
    for (let i = 1; i < edges.length; i++) {
      slab([edges[i - 1][0], edges[i][0], edges[i][1], edges[i - 1][1]], 0.16, approachHeight)
    }
  }
  for (const [[x, z], [endX, endZ]] of railSegments) {
    const count = Math.ceil(Math.hypot(endX - x, endZ - z) / 0.45)
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      const px = x + (endX - x) * t, pz = z + (endZ - z) * t
      const y = stepZone(px, pz) > 0 ? -STEP_N * STEP_H : plazaHeight(px, pz)
      out.push({ min: [px - 0.24, y, pz - 0.24], max: [px + 0.24, y + 1.3, pz + 0.24] })
    }
  }
  return out
}

export function colliders() {
  const out = [...portalColliders(portal.x, portal.z, portal.face)]
  for (const { id, pts, width } of MB_OSM.roads) {
    if (!DRIVE_WAYS.has(id)) continue
    for (const { ring, heights, solid } of driveDeckSections(pts, BRIDGE_WAYS.has(id) ? Math.max(6, width) : width)) {
      if (solid) out.push(...footprintColliders(ring, -0.1, Math.max(...heights)))
    }
  }
  // Half-metre sampling keeps a continuous corridor on the two narrow bridge sidewalks.
  const cell = 0.5
  // Horizontal runs of occupied cells keep curved water/building edges tight.
  for (let z = minZ; z < maxZ; z += cell) {
    const cz = z + cell / 2
    const row = front.filter(b => b.top <= cz && cz <= b.bottom)
    let start = minX
    let kind: 'water' | 'building' | null = null
    for (let x = minX; x <= maxX; x += cell) {
      const cx = x + cell / 2
      const building = x < maxX && row.some(({ left, right, building: b }) =>
        left <= cx && cx <= right && insidePoly(cx, cz, b.poly)
        && !fullertonAprons.some(apron => apron.building === b.id && insidePoly(cx, cz, apron.ring)))
      const next = building ? 'building' : x < maxX && isWater(cx, cz) ? 'water' : null
      if (next === kind) continue
      if (kind) {
        const barrier = box((start + x) / 2, z + cell / 2, x - start, cell, 7)
        if (kind === 'water') barrier.movementOnly = true
        out.push(barrier)
      }
      start = x
      kind = next
    }
  }
  // Walkable deck ends stay open. Narrow upright blocks follow the pedestrian rails.
  for (const [path, half, elevated] of [
    [jubilee, jubileeHalfWidth, false], ...driveWalks.map(path => [path, 2.15, true] as const),
  ] as const) {
    const edges = pathEdges(path, half)
    for (let i = 1; i < path.length; i++) {
      for (const side of [0, 1] as const) {
        const [ax, az] = edges[i - 1][side], [bx, bz] = edges[i][side]
        const count = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8)
        for (let j = 0; j < count; j++) {
          const t = (j + 0.5) / count
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t
          if (x < minX - 1 || x > maxX + 1 || z < minZ - 1 || z > maxZ + 1) continue
          const centreZ = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t
          const y = elevated ? approachHeight(centreZ) : jubileeHeight(z)
          out.push({min: [x-0.42,y-0.05,z-0.42], max: [x+0.42,y+1.12,z+0.42]})
        }
      }
    }
  }
  out.push(box(...FOUNTAIN, 6.55, 4.5, 9.2), box(...CUB, 3.48, 3.48, 2.06), box(...parkSign, 0.65, 3.5, 1.9))
  out.push(...footprintColliders(shakeReturn, 0, 3.7))
  for (const rail of rampRails) out.push(...footprintColliders(rail, 0, 1.24))
  for (const { ring, height } of diningFootprints) out.push(...footprintColliders(ring, 0, height))
  out.push(...footprintColliders(kioskFootprint, 0, kiosk.height))
  for (const [x, z] of trees) {
    const ring = Array.from({ length: planterRim.segments }, (_, i): Pt => {
      const angle = i * Math.PI * 2 / planterRim.segments
      return [x + planterRim.radius * Math.sin(angle), z + planterRim.radius * Math.cos(angle)]
    })
    out.push(...footprintColliders(ring, 0, 0.005 + planterRim.height), box(x, z, 0.8, 0.8, 3.5))
  }
  for (const [x, z] of parkLamps) {
    out.push(box(x, z, 0.36, 0.36, 0.5), box(x, z, 0.2, 0.2, 4))
  }
  benches.forEach(([x, z]) => out.push(box(x, z, 0.85, 2.8, 0.9)))
  out.push(...seatBlocks(benchAndLedgeSeats, () => 0))
  return out
}
