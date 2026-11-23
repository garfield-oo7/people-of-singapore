import * as THREE from 'three'
import type { OsmBuilding, Pt } from '../osm'
import { frontage, kerbPoint, kerbRuns, nearWindow, roadOffset, streetSignals, streetTrees } from './streets'
import { RAFFLES_OSM } from './osm.generated'
import { R } from './palette'
import { westPodium } from './overrides'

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
  if (!f || b.id === 1157548671) return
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
    const count = Math.max(1, Math.round(len / f.bay)),
      span = len / count
    for (let j = 0; j < count; j++) {
      const l = j * span,
        r = l + span
      const mid = at((l + r) / 2, 0, 0)
      if (!nearWindow(mid[0], mid[2], 28)) continue
      face(l, r, 0.13, f.height, 0.06, fascia)
      face(l + 0.24, r - 0.24, 0.26, f.height - 0.55, 0.09, glass)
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
  for (const p of RAFFLES_OSM.crossings) {
    if (!nearWindow(p.x, p.z) || p.kind === 'plain') continue
    const run = kerbRuns.reduce((best, r) =>
      Math.abs(roadOffset(r, p.x, p.z) + r.r) < Math.abs(roadOffset(best, p.x, p.z) + best.r) ? r : best,
    )
    const cross = { ...run, ax: p.x, az: p.z }
    for (let u = -run.r + 0.35; u < run.r - 0.25; u += 0.85)
      batch.cap(
        [kerbPoint(cross, -1.7, u), kerbPoint(cross, 1.7, u), kerbPoint(cross, 1.7, u + 0.38), kerbPoint(cross, -1.7, u + 0.38)],
        0.15,
        paint,
      )
  }
  for (const [x, z] of streetSignals) {
    post(batch, x, z, 0.1, 0.12, 3.7, metal)
    post(batch, x, z, 0.24, 2.9, 3.9, metal, 4)
    post(batch, x, z, 0.25, 3.54, 3.68, color(R.HYDRANT), 4)
  }
  for (const [i, [x, z]] of streetTrees.entries()) {
    post(batch, x, z, 0.18, 0.1, 3.65, asphaltEdge)
    // Three overlapping faceted leaf masses form a street canopy with a clear trunk below.
    for (let k = 0; k < 3; k++) {
      const ox = x + Math.cos(i + k * 2.1) * 1.05,
        oz = z + Math.sin(i + k * 2.1) * 1.05,
        h = 4.75 + (i % 3) * 0.36 + k * 0.28
      const leaf = color(k % 2 ? R.STREET_LEAF : R.PLANTER_GREEN)
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4,
          b = ((j + 1) * Math.PI) / 4
        const v = [ox + Math.cos(a) * 2, h, oz + Math.sin(a) * 2],
          w = [ox + Math.cos(b) * 2, h, oz + Math.sin(b) * 2]
        batch.tri(w, v, [ox, h + 1.75, oz], leaf)
        batch.tri(v, w, [ox, h - 1.45, oz], leaf)
      }
    }
  }
}

// The east frontage opens towards the Market/Malacca turn. In frame
// 1877793881 the silver fins flare around the sheltered entrance.
export function marketArcadeFins(batch: Batch, ring: readonly Pt[]) {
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
        panel(batch, v(-0.12, lo, l), v(0.12, lo, l), v(0.12, hi, h), v(-0.12, hi, h), frame)
      }
    }
  }
}
