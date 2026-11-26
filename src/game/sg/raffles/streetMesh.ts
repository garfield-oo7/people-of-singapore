import * as THREE from 'three'
import type { OsmBuilding, Pt } from '../osm'
import { frontage, kerbPoint, kerbRuns, nearWindow, roadOffset, streetLamps, streetSignals, streetTrees } from './streets'
import { RAFFLES_OSM } from './osm.generated'
import { R } from './palette'
import { chuliaPodium, westPodium } from './overrides'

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

export function addStreets(batch: Batch) {
  for (const run of kerbRuns) {
    const steps = Math.ceil(run.length / 2)
    for (let j = 0; j < steps; j++) {
      const a = (j * run.length) / steps,
        b = ((j + 1) * run.length) / steps
      for (const side of [-1, 1]) {
        const [x, z] = kerbPoint(run, (a + b) / 2, side * (run.r + 0.3))
        if (!nearWindow(x, z, 3) || kerbRuns.some((other) => other.name !== run.name && roadOffset(other, x, z) < 0.3)) continue
        const strip = (inner: number, outer: number, y: number, col: THREE.Color) =>
          batch.cap(
            [kerbPoint(run, a, side * inner), kerbPoint(run, b, side * inner), kerbPoint(run, b, side * outer), kerbPoint(run, a, side * outer)],
            y,
            col,
          )
        strip(run.r, run.r + 2.25, 0.132, pavement)
        strip(run.r, run.r + 0.18, 0.14, asphaltEdge)
        strip(run.r - 0.26, run.r - 0.17, 0.065, yellow)
        strip(run.r - 0.45, run.r - 0.36, 0.065, yellow)
      }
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
  // the narrow median on Malacca Street. Leave gaps at junctions.
  for (const [ax, az, bx, bz] of [
    [-134, -65, -136, 40],
    [-119, -69, -122, 35],
    [-111, 61, -80, 64],
    [-78, 64, -35, 69],
    [-91, 54.7, -65, 56.9],
    [-54, 57.8, -36, 59.3],
    [-95, -88, -27, -81],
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
    post(batch, x, z, 0.18, 0.1, 5.9, asphaltEdge)
    // Low shrubs in the planted strips below the canopy (Market and Malacca frames).
    const alongMarket = x < -115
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
    // Three overlapping faceted leaf masses form a street canopy with a clear trunk below.
    for (let k = 0; k < 3; k++) {
      const ox = x + Math.cos(i + k * 2.1) * 2.1,
        oz = z + Math.sin(i + k * 2.1) * 2.1,
        h = 6.85 + (i % 3) * 0.65 + k * 0.28
      const leaf = color(k % 2 ? R.STREET_LEAF : R.PLANTER_GREEN)
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4,
          b = ((j + 1) * Math.PI) / 4
        const crown = (angle: number, r: number, y: number) => [ox + Math.cos(angle) * r * 1.65, y, oz + Math.sin(angle) * r * 1.65]
        const lowA = crown(a, 1.3, h - 0.95),
          lowB = crown(b, 1.3, h - 0.95)
        const aMid = crown(a, 2.05, h + 0.08),
          bMid = crown(b, 2.05, h + 0.08)
        const hiA = crown(a, 0.94, h + 1.35),
          hiB = crown(b, 0.94, h + 1.35)
        panel(batch, lowB, lowA, aMid, bMid, leaf)
        panel(batch, bMid, aMid, hiA, hiB, leaf)
        batch.tri(hiB, hiA, [ox, h + 2.5, oz], leaf)
        batch.tri(lowA, lowB, [ox, h - 1.15, oz], leaf)
      }
    }
  }
}

// The east frontage opens towards the Market/Malacca turn. In frame
// 1877793881 the silver fins flare around the sheltered entrance.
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
export function chuliaPiers(batch: Batch, ring: readonly Pt[]) {
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i],
      [bx, bz] = ring[(i + 1) % ring.length]
    if (Math.abs(bx - ax) < 45 || az < -106 || bz < -106) continue
    for (let j = 0; j < 7; j++) {
      const t = (j + 0.5) / 7
      post(batch, ax + (bx - ax) * t, az + (bz - az) * t, 1.05, 0.1, chuliaPodium.height, color(R.UOB_STONE), 4)
    }
  }
}
