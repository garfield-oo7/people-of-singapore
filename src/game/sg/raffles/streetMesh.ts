import { concourseSections, piers, planters, pierRadius } from '../../../../shared/net/boatQuay'
import * as THREE from 'three'
import type { OsmBuilding, Pt } from '../osm'
import { type KerbRun, frontage, kerbPoint, kerbRuns, nearWindow, pavingY, roadOffset, streetLamps, streetSignals, streetTrees } from './streets'
import { RAFFLES_OSM } from './osm.generated'
import { R } from './palette'
import { arcadeEntrance, chuliaPodium, isArcadeFront, ofcPlaza, westPodium } from './overrides'

type Batch = {
  skin: number
  tri(a: number[], b: number[], c: number[], color: THREE.Color, uv?: number[]): void
  cap(p: readonly Pt[], y: number, c: THREE.Color, facing?: 'up' | 'down'): void
}
const color = (s: string) => new THREE.Color(s)
const pavement = color(R.GRANITE),
  asphaltEdge = color(R.SEAT_CAP),
  paint = color(R.ROAD_PAINT),
  yellow = color(R.KERB_YELLOW)
const metal = color(R.IRON),
  glass = color(R.LOBBY_GLASS),
  frame = color(R.ALUMINIUM)
function panel(batch: Batch, a: number[], b: number[], c: number[], d: number[], col: THREE.Color) {
  batch.tri(a, b, c, col)
  batch.tri(a, c, d, col)
}

export function addFrontage(batch: Batch, b: OsmBuilding, ring: readonly Pt[]) {
  if (b.street === 'Boat Quay' && ['26', '27', '28'].includes(b.no ?? '')) {
    const harrys = b.no === '28'
    // The short river-facing edge is furthest northeast. Party walls extend inland.
    const edge = ring
      .map((p, i) => {
        const q = ring[(i + 1) % ring.length]
        return { p, q, score: p[0] + q[0] - p[1] - q[1] }
      })
      .sort((a, b) => b.score - a.score)[0]
    const [ax, az] = edge.p,
      [bx, bz] = edge.q
    const len = Math.hypot(bx - ax, bz - az),
      ux = (bx - ax) / len,
      uz = (bz - az) / len
    const at = (t: number, y: number, out: number) => [ax + t * ux - uz * out, y, az + t * uz + ux * out]
    batch.skin = 0
    const cornice = color(harrys ? R.PAVILION_CORNICE : R.CANOPY_GOLD)
    const face = (l: number, r: number, low: number, high: number, out: number, c: THREE.Color) =>
      panel(batch, at(l, low, out), at(r, low, out), at(r, high, out), at(l, high, out), c)
    const count = Math.max(1, Math.round(len / 3))
    for (const y of [4.8, 5.15, 9.15]) face(0, len, y, y + 0.16, 0.2, cornice)
    for (let j = 0; j < count; j++) {
      const l = (j * len) / count + 0.08,
        r = ((j + 1) * len) / count - 0.08
      panel(batch, at(l, 0.12, 0.06), at(r, 0.12, 0.06), at(r, 3.5, 0.06), at(l, 3.5, 0.06), glass)
      face(l, l + 0.22, 0.16, 4.8, 0.19, cornice)
      face(r - 0.22, r, 0.16, 4.8, 0.19, cornice)
      face(l + 0.35, r - 0.35, 0.2, 2.7, 0.1, color(R.BRONZE))
      face(l + 0.5, r - 0.5, 0.72, 2.46, 0.12, glass)
      face((l + r) / 2 - 0.04, (l + r) / 2 + 0.04, 0.62, 2.58, 0.14, frame)
      batch.skin = 10
      panel(batch, at(l, 0.16, 1.7), at(r, 0.16, 1.7), at(r, 0.16, 0.08), at(l, 0.16, 0.08), color(R.QUAY_ROOF))
      batch.skin = 0
      for (let arc = 0; arc < 6; arc++)
        for (let stripe = 0; stripe < 3; stripe++) {
          const a = l + ((r - l) * stripe) / 3,
            b = l + ((r - l) * (stripe + 1)) / 3
          const hood = (t: number, k: number) =>
            at(t, 3.25 + 1.25 * Math.cos((k * Math.PI) / 12), 1.45 * Math.sin((k * Math.PI) / 12) + 0.1)
          panel(batch, hood(a, arc), hood(b, arc), hood(b, arc + 1), hood(a, arc + 1), pavement)
          panel(
            batch,
            hood(a, arc + 1),
            hood(b, arc + 1),
            hood(b, arc),
            hood(a, arc),
            color(harrys ? (stripe === 1 ? R.PAVILION_IVORY : R.QUAY_BLUE) : R.IRON),
          )
        }
    }
    return
  }
  const f = frontage(b)
  if (!f || b.id === 1157548671 || b.id === chuliaPodium.id) return
  // The mall's east elevation and Chevron's round portico are authored separately.
  const fascia = color(f.fascia)
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [ex, ez] = ring[(i + 1) % ring.length]
    const len = Math.hypot(ex - x, ez - z)
    if (len < 3 || !nearWindow((x + ex) / 2, (z + ez) / 2, len / 2 + 28)) continue
    if (b.id === 407705492 && Math.abs(ez - z) > westPodium.minFrontage && x >= westPodium.parkSideX && ex >= westPodium.parkSideX) continue
    if (b.id === arcadeEntrance.id && isArcadeFront([x, z], [ex, ez])) continue
    const ux = (ex - x) / len,
      uz = (ez - z) / len
    const at = (t: number, y: number, out: number) => [x + ux * t - uz * out, y, z + uz * t + ux * out]
    const face = (l: number, r: number, lo: number, hi: number, out: number, c: THREE.Color) =>
      panel(batch, at(l, lo, out), at(r, lo, out), at(r, hi, out), at(l, hi, out), c)
    if (b.id === 407705492 && z > 50 && ez > 50) {
      // Reddish horizontal panels of the mall above the Malacca Street colonnade.
      for (let y = 4.6; y < 14; y += 1.1) face(0, len, y, y + 0.95, 0.08, color(R.RED_GRANITE))
    }
    const count = Math.max(1, Math.round(len / f.bay)),
      span = len / count
    for (let j = 0; j < count; j++) {
      const l = j * span,
        r = l + span
      const mid = at((l + r) / 2, 0, 0)
      if (!nearWindow(mid[0], mid[2], 28)) continue
      face(l, r, 0.13, f.height, 0.06, fascia)
      batch.skin = 9
      face(l + 0.24, r - 0.24, 0.26, f.height - 0.55, 0.09, glass)
      batch.skin = 0
      face(l + 0.18, r - 0.18, f.height - 1.25, f.height - 1.13, 0.11, frame)
      face(l + span / 2 - 0.05, l + span / 2 + 0.05, 0.16, f.height - 0.55, 0.12, frame)
      if (j === Math.floor(count / 2)) {
        face(l + span * 0.22, r - span * 0.22, 0.15, 2.9, 0.14, metal)
        face(l + span * 0.23, r - span * 0.23, 0.18, 2.78, 0.16, glass)
        face(l + span * 0.5 - 0.035, l + span * 0.5 + 0.035, 0.18, 2.8, 0.18, frame)
        face(l + span * 0.52, l + span * 0.52 + 0.06, 0.9, 1.45, 0.2, frame)
      }
      const y = f.height
      panel(batch, at(l, y, f.canopy), at(r, y, f.canopy), at(r, y, 0.1), at(l, y, 0.1), fascia)
      panel(batch, at(l, y - 0.18, f.canopy), at(r, y - 0.18, f.canopy), at(r, y, f.canopy), at(l, y, f.canopy), fascia)
      panel(batch, at(l, y - 0.18, 0.1), at(r, y - 0.18, 0.1), at(r, y - 0.18, f.canopy), at(l, y - 0.18, f.canopy), asphaltEdge)
    }
  }
}

function post(batch: Batch, x: number, z: number, r: number, lo: number, hi: number, c: THREE.Color, sides = 6) {
  for (let i = 0; i < sides; i++) {
    const a = (i * 2 * Math.PI) / sides,
      b = ((i + 1) * 2 * Math.PI) / sides
    const ax = x + r * Math.cos(a),
      az = z + r * Math.sin(a),
      bx = x + r * Math.cos(b),
      bz = z + r * Math.sin(b)
    panel(batch, [bx, lo, bz], [ax, lo, az], [ax, hi, az], [bx, hi, bz], c)
  }
}

// Look out from a junction along each arm. Its first neighbour on this side
// shares the corner, even where the road changes name or a third arm joins.
function streetCorner(run: KerbRun, end: boolean, side: number) {
  const x = end ? run.bx : run.ax, z = end ? run.bz : run.az
  const ux = end ? -run.ux : run.ux, uz = end ? -run.uz : run.uz
  let angle = Infinity, neighbour: KerbRun | undefined
  for (const other of kerbRuns) {
    if (other === run) continue
    const direction = other.ax === x && other.az === z ? 1 : other.bx === x && other.bz === z ? -1 : 0
    if (!direction) continue
    const vx = direction * other.ux, vz = direction * other.uz
    const turn = Math.atan2(side * (uz * vx - ux * vz), ux * vx + uz * vz)
    const a = turn < 0 ? turn + Math.PI * 2 : turn
    if (a < angle) {
      angle = a
      neighbour = other
    }
  }
  // At bends share a mitre and taper the narrower approach. A side
  // street instead meets the through road where their edge lines cross.
  const sin = Math.sin(angle), cos = Math.cos(angle)
  const bend = cos < -0.5
  const radius = neighbour?.r ?? run.r
  const r = bend ? Math.max(run.r, radius) : run.r
  // On short spurs like Bonham, stop the outer paving before it folds
  // over the next kerb. Both arms use the same limit at the corner.
  const limit = neighbour && !bend && sin > 0
    ? Math.min(run.length * sin - radius - r * cos, neighbour.length * sin - r - radius * cos) / (1 + cos)
    : Infinity
  const corner = (offset: number): Pt => {
    const inset = Math.min(offset, limit)
    const d = r + inset
    const t = !neighbour ? 0 : bend ? d / Math.tan(angle / 2) : (radius + inset + d * cos) / sin
    return [x + t * ux + side * d * uz, z + t * uz - side * d * ux]
  }
  return { corner, taper: r > run.r }
}

export function addStreets(batch: Batch) {
  const asphalt = color(R.ROAD)
  for (const run of kerbRuns) {
    for (const side of [-1, 1]) {
      const start = streetCorner(run, false, side), end = streetCorner(run, true, -side)
      const edge = (offset: number): Pt[] => {
        const points = [start.corner(offset)]
        const taper = Math.min(6, run.length / 2)
        if (start.taper) points.push(kerbPoint(run, taper, side * (run.r + offset)))
        if (end.taper) points.push(kerbPoint(run, run.length - taper, side * (run.r + offset)))
        points.push(end.corner(offset))
        return points
      }
      const strip = (inner: number, outer: number, y: number, col: THREE.Color) =>
        batch.cap([...edge(inner), ...edge(outer).reverse()], y, col)
      batch.cap([[run.ax, run.az], [run.bx, run.bz], ...edge(0).reverse()], pavingY.asphalt, asphalt)
      strip(0, 2.25, 0.132, pavement)
      strip(0, 0.18, 0.14, asphaltEdge)
      strip(-0.26, -0.17, pavingY.stripe, yellow)
      strip(-0.45, -0.36, pavingY.stripe, yellow)
    }
  }
  for (const [x, z, dx, dz] of [
    [-126, 20, 0.06, -1],
    [-122, -63, 0.08, -1],
    [-7, -76, -1, 0.12],
    [-58, 60, -1, -0.08],
  ]) {
    const at = (u: number, v: number): Pt => [x + dx * v + dz * u, z + dz * v - dx * u]
    batch.cap([at(-0.12, -2.5), at(0.12, -2.5), at(0.12, 0.55), at(0.65, 0.55), at(0, 2.2), at(-0.65, 0.55), at(-0.12, 0.55)], 0.073, paint)
  }
  // Yellow boxes at the two turning approaches visible in the 2023 frames.
  for (const [x, z] of [
    [-127.5, 49.5],
    [-59, 59],
  ]) {
    const corners: Pt[] = [
      [-3, -2.6],
      [3, -2.6],
      [3, 2.6],
      [-3, 2.6],
    ]
    for (const [i, j] of [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 2],
      [1, 3],
    ]) {
      const [ax, az] = corners[i],
        [bx, bz] = corners[j],
        l = Math.hypot(bx - ax, bz - az),
        dx = ((bz - az) / l) * 0.077,
        dz = ((ax - bx) / l) * 0.077
      batch.cap(
        [
          [x + ax + dx, z + az + dz],
          [x + ax - dx, z + az - dz],
          [x + bx - dx, z + bz - dz],
          [x + bx + dx, z + bz + dz],
        ],
        0.081,
        yellow,
      )
    }
  }
  for (const p of RAFFLES_OSM.crossings) {
    if (!nearWindow(p.x, p.z) || p.kind === 'plain') continue
    const run = kerbRuns.reduce((best, r) =>
      Math.abs(roadOffset(r, p.x, p.z) + r.r) < Math.abs(roadOffset(best, p.x, p.z) + best.r) ? r : best,
    )
    const cross = { ...run, ax: p.x, az: p.z }
    if (p.kind === 'signals') {
      for (const t of [-1.65, 1.65]) {
        for (let u = -run.r + 0.2; u + 0.65 < run.r; u += 1.25) {
          batch.cap(
            [kerbPoint(cross, t, u), kerbPoint(cross, t + 0.18, u), kerbPoint(cross, t + 0.18, u + 0.65), kerbPoint(cross, t, u + 0.65)],
            0.15,
            paint,
          )
        }
      }
      continue
    }
    for (let u = -run.r + 0.35; u < run.r - 0.25; u += 0.85)
      batch.cap(
        [kerbPoint(cross, -1.7, u), kerbPoint(cross, 1.7, u), kerbPoint(cross, 1.7, u + 0.38), kerbPoint(cross, -1.7, u + 0.38)],
        0.15,
        paint,
      )
  }
  for (const [x, z] of streetSignals) {
    post(batch, x, z, 0.1, 0.12, 3.7, metal)
    // The vehicle head faces the approach. The lower pedestrian head faces across it.
    for (const [bottom, axis] of [
      [2.8, 0],
      [1.85, 1],
    ]) {
      const at = (u: number, y: number, v: number) => (axis ? [x + v, y, z + u] : [x + u, y, z + v])
      const h = axis ? 0.55 : 1.05
      post(batch, x, z, 0.36, bottom, bottom + h, metal, 4)
      for (let k = 0; k < (axis ? 2 : 3); k++) {
        const cy = bottom + h - (k + 0.5) * (axis ? 0.26 : 0.32)
        const lens = k === 0 ? color(R.HYDRANT) : asphaltEdge
        for (let n = 0; n < 8; n++) {
          const a = (n * Math.PI) / 4,
            b = a + Math.PI / 4
          const center = at(0, cy, 0.37),
            left = at(Math.cos(a) * 0.11, cy + Math.sin(a) * 0.11, 0.37),
            right = at(Math.cos(b) * 0.11, cy + Math.sin(b) * 0.11, 0.37)
          batch.tri(center, left, right, lens)
          batch.tri(center, right, left, lens)
        }
      }
    }
  }
  for (const [x, z] of streetLamps) {
    post(batch, x, z, 0.1, 0.13, 7.0, metal)
    const dx = x < -115 ? -1.8 : 0,
      dz = x < -115 ? 0 : z > 0 ? -1.8 : 1.8
    const rail: Pt[] = [
      [x - 0.08, z - 0.08],
      [x + 0.08, z + 0.08],
      [x + dx + 0.08, z + dz + 0.08],
      [x + dx - 0.08, z + dz - 0.08],
    ]
    batch.cap(rail, 7, metal)
    batch.cap(rail, 6.91, metal, 'down')
    post(batch, x + dx, z + dz, 0.37, 6.82, 7.1, metal)
    batch.skin = 8
    const lamp: Pt[] = Array.from({ length: 8 }, (_, n) => [
      x + dx + 0.36 * Math.cos((n * Math.PI) / 4),
      z + dz + 0.36 * Math.sin((n * Math.PI) / 4),
    ])
    batch.cap(lamp, 6.82, color(R.LAMP_LIGHT), 'down')
    batch.skin = 0
  }
  // Planted strips extend between trees along both Market Street kerbs and
  // the two sides of Malacca Street. Leave gaps at junctions.
  for (const [ax, az, bx, bz] of [
    [-134, -65, -136, 40],
    [-115.7, -69, -123.3, 35],
    [-111, 61.5, -80, 64.5],
    [-78, 64, -35, 69],
    [-91, 50.4, -65, 52.6],
    [-54, 53.6, -36, 55.1],
    [-95, -89.4, -27, -80.7],
  ]) {
    const runX = bx - ax, runZ = bz - az
    const length = Math.hypot(runX, runZ)
    const n = Math.ceil(length / 2)
    const point = (t: number, offset: number): Pt => [
      ax + runX * t - (runZ / length) * offset,
      az + runZ * t + (runX / length) * offset,
    ]
    for (let i = 0; i < n; i++) {
      const start = i / n, mid = (i + 0.5) / n, end = (i + 1) / n
      // Each cap meets the next at a shared edge, without overlapping top faces.
      const bed = [
        point(start, -0.38), point(mid, -0.65), point(end, -0.38),
        point(end, 0.38), point(mid, 0.65), point(start, 0.38),
      ]
      const leaf = color(i % 3 ? R.STREET_LEAF : R.PLANTER_GREEN)
      batch.cap(bed, 0.57, leaf)
      bed.forEach(([a, b], j) => {
        if ((j === 2 && i < n - 1) || (j === 5 && i > 0)) return
        const [c, d] = bed[(j + 1) % bed.length]
        panel(batch, [c, 0.14, d], [a, 0.14, b], [a, 0.57, b], [c, 0.57, d], leaf)
      })
    }
  }
  for (const [i, [x, z]] of streetTrees.entries()) {
    const trunk = color(R.BRONZE_DARK)
    post(batch, x, z, 0.23, 0.05, 4.8, trunk)
    // Low shrubs in the planted strips below the canopy (Market and Malacca frames).
    const alongMarket = x < -115 && z > -90
    for (let j = -3; j <= 3; j++) {
      const variation = Math.sin(i * 11 + j * 3) * 0.19
      const cx = x + (alongMarket ? variation : j * 0.7),
        cz = z + (alongMarket ? j * 0.7 : variation)
      const shape: Pt[] = Array.from({ length: 7 }, (_, k) => [cx + 0.72 * Math.cos(k * 0.8976), cz + 0.72 * Math.sin(k * 0.8976)])
      const hedge = color(j % 2 ? R.STREET_LEAF : R.PLANTER_GREEN)
      for (let k = 0; k < shape.length; k++) {
        const [a, b] = shape[k],
          [u, v] = shape[(k + 1) % shape.length]
        batch.tri([u, 0.22, v], [a, 0.22, b], [cx, 0.72 + variation, cz], hedge)
      }
    }
    // Fork the trunk into the three crowns. Previously the higher crowns
    // floated more than a metre above the end of the straight post.
    for (let k = 0; k < 3; k++) {
      const ox = x + Math.cos(i + k * 2.1) * 2.1,
        oz = z + Math.sin(i + k * 2.1) * 2.1,
        h = 6.85 + (i % 3) * 0.65 + k * 0.28
      const leaf = color(k % 2 ? R.STREET_LEAF : R.PLANTER_GREEN)
      const limb = (j: number, top: boolean) => {
        const a = j * Math.PI / 2, r = top ? 0.12 : 0.21
        return [(top ? ox : x) + r * Math.cos(a), top ? h : 3.25, (top ? oz : z) + r * Math.sin(a)]
      }
      for (let j = 0; j < 4; j++) panel(batch, limb(j+1,false), limb(j,false), limb(j,true), limb(j+1,true), trunk)
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4,
          b = ((j + 1) * Math.PI) / 4
        const crown = (angle: number, r: number, y: number) => {
          const variation = Math.sin(3 * angle + i + 2 * k)
          const spread = r * (1.55 + 0.19 * variation)
          return [ox + Math.cos(angle) * spread, y + 0.24 * variation, oz + Math.sin(angle) * spread]
        }
        const lowA = crown(a, 1.3, h - 0.95),
          lowB = crown(b, 1.3, h - 0.95)
        const aMid = crown(a, 2.05, h + 0.08),
          bMid = crown(b, 2.05, h + 0.08)
        const hiA = crown(a, 1.32, h + 1.35),
          hiB = crown(b, 1.32, h + 1.35)
        panel(batch, lowB, lowA, aMid, bMid, leaf)
        panel(batch, bMid, aMid, hiA, hiB, leaf)
        batch.tri(hiB, hiA, [ox, h + 1.86, oz], leaf)
        batch.tri(lowA, lowB, [ox, h - 1.15, oz], leaf)
      }
    }
  }
}

// The east frontage opens towards the Market/Malacca turn. In frame
// 1877793881 the silver fins flare around the sheltered entrance.
/** A quad wound to face `normal`, so the single-sided city material shows it. */
function facing(batch: Batch, a: number[], b: number[], c: number[], d: number[], col: THREE.Color, normal: number[], uv?: number[]) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
  const ok = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] >= 0
  const [u0, v0, u1, v1] = uv ?? []
  const uvs = uv ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] : null
  const tri = (i: number, j: number, k: number) => {
    const p = [a, b, c, d]
    batch.tri(p[i], p[j], p[k], col, uvs ? [...uvs[i], ...uvs[j], ...uvs[k]] : undefined)
  }
  if (ok) (tri(0, 1, 2), tri(0, 2, 3))
  else (tri(0, 2, 1), tri(0, 3, 2))
}

/**
 * The Arcade's park face: pale wall and strip windows above the lintel, one dark recessed bay with two
 * square piers, and a narrow dark side opening either side. `windows` maps a height to the facade v so
 * the strip windows line up with the building's other faces.
 */
function facingTri(batch: Batch, a: number[], b: number[], c: number[], col: THREE.Color, normal: number[]) {
  const n = [
    (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
    (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
  ]
  if (n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] >= 0) batch.tri(a, b, c, col)
  else batch.tri(a, c, b, col)
}

/**
 * Placement along ring edge i, from its first vertex: `t` metres along, `out` metres away from the part's
 * centre whichever way the ring runs, and both face normals.
 */
function edgeFrame(ring: readonly Pt[], i: number) {
  const [x, z] = ring[i],
    [ex, ez] = ring[(i + 1) % ring.length]
  const len = Math.hypot(ex - x, ez - z),
    ux = (ex - x) / len,
    uz = (ez - z) / len
  // The ring's winding, not its centroid, says which side is outside: concave parts put the centroid outdoors.
  const area2 = ring.reduce((sum, p, k) => {
    const q = ring[(k + 1) % ring.length]
    return sum + p[0] * q[1] - q[0] * p[1]
  }, 0)
  const side = area2 > 0 ? -1 : 1
  const at = (t: number, y: number, out: number) => [x + ux * t - uz * out * side, y, z + uz * t + ux * out * side]
  return { len, at, outward: [-uz * side, 0, ux * side], along: [ux, 0, uz] }
}

export function arcadeFront(batch: Batch, ring: readonly Pt[], wallTop: number, stone: THREE.Color, windows: (y: number) => number) {
  const i = ring.findIndex((p, k) => isArcadeFront(p, ring[(k + 1) % ring.length]))
  if (i < 0) throw new Error('The Arcade park edge is missing from its part')
  const { len, at, outward, along } = edgeFrame(ring, i)
  const face = (l: number, r: number, lo: number, hi: number, out: number, col: THREE.Color, uv?: number[]) =>
    facing(batch, at(l, lo, out), at(r, lo, out), at(r, hi, out), at(l, hi, out), col, outward, uv)
  const { width, height, depth, lintelTop, sideOpening } = arcadeEntrance
  const l0 = len / 2 - width / 2,
    r0 = len / 2 + width / 2
  const recess = color(R.ARCADE_RECESS),
    soffit = stone.clone().multiplyScalar(0.82)
  batch.skin = 2
  const bays = Math.max(1, Math.round(len / 3.1))
  face(0, len, lintelTop, wallTop, 0, stone, [0, windows(lintelTop), bays, windows(wallTop)])
  batch.skin = 0
  face(0, l0, 0, lintelTop, 0, stone)
  face(r0, len, 0, lintelTop, 0, stone)
  face(l0, r0, height, lintelTop, 0, stone)
  face(l0, r0, 0, height, -depth, recess)
  facing(batch, at(l0, 0, 0), at(l0, 0, -depth), at(l0, height, -depth), at(l0, height, 0), stone, along)
  facing(batch, at(r0, 0, 0), at(r0, 0, -depth), at(r0, height, -depth), at(r0, height, 0), stone, along.map((v) => -v))
  facing(batch, at(l0, height, 0), at(r0, height, 0), at(r0, height, -depth), at(l0, height, -depth), soffit, [0, -1, 0])
  for (const t of [1 / 3, 2 / 3]) {
    const u = l0 + width * t,
      a = u - 0.3,
      b = u + 0.3,
      back = -0.9
    face(a, b, 0, height, back + 0.6, stone)
    facing(batch, at(a, 0, back), at(a, 0, back + 0.6), at(a, height, back + 0.6), at(a, height, back), stone, along.map((v) => -v))
    facing(batch, at(b, 0, back), at(b, 0, back + 0.6), at(b, height, back + 0.6), at(b, height, back), stone, along)
  }
  for (const [a, b] of [
    [l0 - sideOpening.gap - sideOpening.width, l0 - sideOpening.gap],
    [r0 + sideOpening.gap, r0 + sideOpening.gap + sideOpening.width],
  ])
    face(a, b, 0.02, sideOpening.height, 0.03, recess)
}

const near = (a: Pt, b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05

/** OFC's canopy over roof part `poly`: a sloped glass soffit and top with a silver fascia, on round columns at the tower. */
export function ofcCanopy(batch: Batch, poly: readonly Pt[]) {
  const [[ax, az], [bx, bz]] = ofcPlaza.towerEdge
  const len = Math.hypot(bx - ax, bz - az)
  const fromTower = ([x, z]: Pt) => Math.abs(((x - ax) * (bz - az) - (z - az) * (bx - ax)) / len)
  const reach = Math.max(...poly.map(fromTower))
  const y = (p: Pt) => ofcPlaza.low + ((ofcPlaza.high - ofcPlaza.low) * fromTower(p)) / reach
  const glassColor = color(R.OFC_CANOPY),
    silver = color(R.PAVILION_CORNICE)
  const v = (p: Pt, lift: number) => [p[0], y(p) + lift, p[1]]
  batch.skin = 12
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
    facingTri(batch, v(poly[a], 0), v(poly[b], 0), v(poly[c], 0), glassColor, [0, -1, 0])
    facingTri(batch, v(poly[a], ofcPlaza.fascia), v(poly[b], ofcPlaza.fascia), v(poly[c], ofcPlaza.fascia), glassColor, [0, 1, 0])
  }
  batch.skin = 0
  // The tower closes only part of its edge, so every edge keeps its fascia.
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]
    const { outward } = edgeFrame(poly, i)
    facing(batch, v(p, 0), v(q, 0), v(q, ofcPlaza.fascia), v(p, ofcPlaza.fascia), silver, outward)
  })
  for (const [x, z] of ofcColumns(poly)) post(batch, x, z, 0.45, 0, y([x, z]), silver, 10)
}

/** Column centres 1.6 m in front of the tower edge, on the canopy's side of it. */
export function ofcColumns(poly: readonly Pt[]): Pt[] {
  const [[ax, az], [bx, bz]] = ofcPlaza.towerEdge
  const len = Math.hypot(bx - ax, bz - az)
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length,
    cz = poly.reduce((s, p) => s + p[1], 0) / poly.length
  let nx = (bz - az) / len,
    nz = -(bx - ax) / len
  if ((cx - ax) * nx + (cz - az) * nz < 0) (nx = -nx), (nz = -nz)
  return ofcPlaza.columns.map((t): Pt => [ax + (bx - ax) * t + nx * 1.6, az + (bz - az) * t + nz * 1.6])
}

/** OFC's planted car-park faces: foliage above a silver ledge, over the shop band. */
export function ofcGreenWall(batch: Batch, id: number, ring: readonly Pt[], wallTop: number) {
  const wall = ofcPlaza.greenWalls.find((w) => w.id === id)
  if (!wall) return
  const silver = color(R.PAVILION_CORNICE),
    leaf = color(R.STREET_LEAF)
  for (const [p, q] of wall.edges) {
    const i = ring.findIndex((a, k) => {
      const b = ring[(k + 1) % ring.length]
      return (near(a, p) && near(b, q)) || (near(a, q) && near(b, p))
    })
    if (i < 0) throw new Error(`OFC green wall edge is missing from part ${id}`)
    const { len, at, outward } = edgeFrame(ring, i)
    const face = (lo: number, hi: number, out: number, col: THREE.Color) =>
      facing(batch, at(0, lo, out), at(len, lo, out), at(len, hi, out), at(0, hi, out), col, outward)
    batch.skin = 13
    face(wall.from, wallTop, 0.08, leaf)
    batch.skin = 0
    face(wall.from - 0.25, wall.from, 0.16, silver)
  }
}

export function marketArcadeFins(batch: Batch, ring: readonly Pt[]) {
  // Recessed planting behind the flared screen at the 18 m City Room.
  for (const [x, z] of [
    [-143, 42],
    [-143, 57],
    [-149, 48],
    [-151, 55],
  ]) {
    post(batch, x, z, 0.18, 0.15, 4.0, asphaltEdge)
    const foliage: Pt[] = Array.from({ length: 8 }, (_, i) => [x + 2.2 * Math.cos((i * Math.PI) / 4), z + 1.8 * Math.sin((i * Math.PI) / 4)])
    foliage.forEach(([ax, az], i) => {
      const [bx, bz] = foliage[(i + 1) % foliage.length]
      batch.tri([bx, 4.8, bz], [ax, 4.8, az], [x, 6.3, z], color(R.PLANTER_GREEN))
      batch.tri([ax, 4.8, az], [bx, 4.8, bz], [x, 3.8, z], color(R.STREET_LEAF))
    })
  }
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [bx, bz] = ring[(i + 1) % ring.length]
    const length = Math.hypot(bx - x, bz - z)
    if (Math.abs(bz - z) < 18 || (x + bx) / 2 < -145) continue
    const count = Math.ceil(length / 1.45),
      ux = (bx - x) / length,
      uz = (bz - z) / length
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count
      const fx = x + (bx - x) * t,
        fz = z + (bz - z) * t
      const side = Math.sign(fz - 50)
      const bend = side * Math.max(0, 1 - Math.abs(fz - 50) / 17) * 6
      const levels = [
        [0.15, bend],
        [8, bend * 0.8],
        [15, bend * 0.3],
        [20, 0],
        [27.2, 0],
      ]
      for (let k = 1; k < levels.length; k++) {
        const [lo, l] = levels[k - 1],
          [hi, h] = levels[k]
        const v = (a: number, y: number, offset: number) => [fx + ux * a - uz * 0.16, y, fz + uz * a + ux * 0.16 + offset]
        panel(batch, v(-0.32, lo, l), v(0.32, lo, l), v(0.32, hi, h), v(-0.32, hi, h), color(R.PAVILION_CORNICE))
      }
    }
  }
}

// The southern face above Chulia Street is carried over a shaded passage
// on stone piers (July 2023 frame 1877791497).
export function addQuayPaving(batch: Batch) {
  batch.skin = 11
  const chulia = kerbRuns.filter(run => run.name === 'Chulia Street')
  for (let i = 1; i < concourseSections.length; i++) {
    const a = concourseSections[i - 1],
      b = concourseSections[i]
    const point = (row: typeof a, k: number) => {
      const x = row.left + ((row.right - row.left) * k) / 6
      if (row !== concourseSections[0]) return [x, row.y, row.z]
      // Meet the angled north kerb under the raised sidewalk.
      const run = chulia.find(r => x >= Math.min(r.ax, r.bx) && x <= Math.max(r.ax, r.bx))!
      const center = run.az + (x - run.ax) * run.uz / run.ux
      return [x, row.y, Math.min(row.z, center - (run.r + 0.4) / Math.abs(run.ux))]
    }
    for (let k = 0; k < 6; k++)
      panel(batch, point(a, k), point(a, k + 1), point(b, k + 1), point(b, k), k % 3 === 0 ? pavement : color(R.FOOTPATH))
    for (const k of [0, 6]) {
      const pa = point(a, k),
        pb = point(b, k),
        qa = [pa[0], 0.02, pa[2]],
        qb = [pb[0], 0.02, pb[2]]
      if (k === 0) panel(batch, pa, pb, qb, qa, asphaltEdge)
      else panel(batch, pb, pa, qa, qb, asphaltEdge)
    }
  }
  batch.skin = 10
  const paving = color(R.QUAY_PAVERS)
  const quayWalk: Pt[] = [
    [-87, -151],
    [-120, -151],
    [-124, -157],
    [-150, -170.6],
    [-159, -178.7],
    [-171, -194.5],
    [-169, -199.8],
    [-158, -205.67],
    [-135.95, -181.1],
    [-100.72, -170.21],
    [-83, -166],
  ]
  batch.cap(quayWalk, 0.095, paving)
  batch.skin = 0
  // Use the south bank vertices of the rendered river itself for the retaining wall.
  const river = RAFFLES_OSM.areas.find((a) => a.id === 9569901)!
  const bank = river.poly.slice(
    river.poly.findIndex(([x]) => x === -9.77),
    river.poly.findIndex(([x]) => x === -191.75) + 1,
  )
  for (let i = 1; i < bank.length; i++) {
    const [x, z] = bank[i - 1],
      [ex, ez] = bank[i],
      length = Math.hypot(ex - x, ez - z)
    const dx = ((ez - z) / length) * 0.65,
      dz = ((x - ex) / length) * 0.65
    panel(batch, [x, 0.08, z], [ex, 0.08, ez], [ex, 0.55, ez], [x, 0.55, z], asphaltEdge)
    panel(batch, [x, 0.55, z], [ex, 0.55, ez], [ex + dx, 0.55, ez + dz], [x + dx, 0.55, z + dz], pavement)
    panel(batch, [ex + dx, 0.08, ez + dz], [x + dx, 0.08, z + dz], [x + dx, 0.55, z + dz], [ex + dx, 0.55, ez + dz], pavement)
  }
}

export function chuliaPiers(batch: Batch) {
  for (const [x, z] of piers) {
    const r = pierRadius
    const corners: Pt[] = [
      [x - r, z - r],
      [x - r, z + r],
      [x + r, z + r],
      [x + r, z - r],
    ]
    corners.forEach(([a, b], i) => {
      const [c, d] = corners[(i + 1) % 4]
      panel(batch, [a, 0, b], [c, 0, d], [c, chuliaPodium.height, d], [a, chuliaPodium.height, b], color(R.UOB_STONE))
    })
  }
  for (const [x, z] of planters) {
    post(batch, x, z, pierRadius, 0, 1.1, pavement, 8)
    post(batch, x, z, 0.85, 1.1, 1.8, color(R.LAWN), 8)
  }
  for (let x = -116; x <= -104; x += 3)
    for (let z = -141; z <= -103; z += 4) {
      batch.skin = 8
      batch.cap(
        [
          [x, z],
          [x + 0.3, z],
          [x + 0.3, z + 0.3],
          [x, z + 0.3],
        ],
        chuliaPodium.height - 0.04,
        paint,
        'down',
      )
    }
  batch.skin = 0
}
