import * as THREE from 'three'
import type { Pt } from './osm'

// Plain geometry builders for city pieces made straight from map data (footprint bodies, roofs,
// the pavement and its paint). Each bucket becomes one mesh with one material.

type V3 = [number, number, number]

export class Geo {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  col: number[] = []
  private c: THREE.Color = new THREE.Color(1, 1, 1)

  color(hex: string | THREE.Color) {
    this.c = typeof hex === 'string' ? new THREE.Color(hex) : hex
    return this
  }

  /** A triangle facing `want` (flipped if its winding faces away). */
  tri(a: V3, b: V3, c: V3, want?: V3, ua: [number, number] = [0, 0], ub: [number, number] = [0, 0], uc: [number, number] = [0, 0]) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const flip = want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0
    const l = Math.hypot(...n) || 1
    const nn: V3 = flip ? [-n[0] / l, -n[1] / l, -n[2] / l] : [n[0] / l, n[1] / l, n[2] / l]
    const verts: [V3, [number, number]][] = flip ? [[a, ua], [c, uc], [b, ub]] : [[a, ua], [b, ub], [c, uc]]
    for (const [p, uv] of verts) {
      this.pos.push(...p)
      this.nor.push(...nn)
      this.uv.push(...uv)
      this.col.push(this.c.r, this.c.g, this.c.b)
    }
  }

  /** A quad a-b-c-d in winding order. Supplying `want` orients its triangles toward that vector. */
  quad(a: V3, b: V3, c: V3, d: V3, want?: V3, uv?: [number, number][]) {
    const u = uv ?? [[0, 0], [1, 0], [1, 1], [0, 1]]
    this.tri(a, b, c, want, u[0], u[1], u[2])
    this.tri(a, c, d, want, u[0], u[2], u[3])
  }

  get empty() {
    return this.pos.length === 0
  }

  build(colors = true) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.computeBoundingSphere()
    return g
  }
}

/** Keep the part of a ring where f(p) >= 0 (Sutherland–Hodgman against one straight cut). */
export function clipRing(ring: readonly Pt[], f: (p: Pt) => number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const fa = f(a)
    const fb = f(b)
    if (fa >= 0) out.push(a)
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

/** Insert a vertex wherever an edge crosses f(p) = 0, so walls can peak at a ridge. */
export function splitRing(ring: readonly Pt[], f: (p: Pt) => number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    out.push(a)
    const fa = f(a)
    const fb = f(b)
    if ((fa > 0 && fb < 0) || (fa < 0 && fb > 0)) {
      const t = fa / (fa - fb)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

/** Triangulate a ring (with holes) into triangles of points. */
export function triangulate(outer: readonly Pt[], holes: readonly (readonly Pt[])[] = []): [Pt, Pt, Pt][] {
  if (outer.length < 3) return []
  const v = (r: readonly Pt[]) => r.map(([x, z]) => new THREE.Vector2(x, z))
  const o = v(outer)
  const hs = holes.map(v)
  const all = [...outer, ...holes.flat()]
  return THREE.ShapeUtils.triangulateShape(o, hs).map(([a, b, c]) => [all[a], all[b], all[c]])
}

/** A horizontal polygon at height y facing up (or down). */
export function cap(g: Geo, ring: readonly Pt[], y: number, up = true, uv?: (p: Pt) => [number, number], holes: readonly (readonly Pt[])[] = []) {
  for (const [a, b, c] of triangulate(ring, holes))
    g.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [0, up ? 1 : -1, 0], uv?.(a), uv?.(b), uv?.(c))
}

/**
 * Vertical walls along a ring (counter-clockwise, so each wall faces out), from `bottom` to `top(p)`.
 * `uv(a, b, along0, y)` maps wall corners; `skip(i)` leaves an edge open.
 */
export function walls(
  g: Geo,
  ring: readonly Pt[],
  bottom: number,
  top: (p: Pt) => number,
  o: { uv?: (along: number, y: number) => [number, number]; skip?: (a: Pt, b: Pt) => boolean } = {},
) {
  let along = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len < 1e-3 || o.skip?.(a, b)) {
      along += len
      continue
    }
    const out: V3 = [(b[1] - a[1]) / len, 0, -(b[0] - a[0]) / len]
    const ta = top(a)
    const tb = top(b)
    const uv = o.uv
    g.quad(
      [a[0], bottom, a[1]],
      [b[0], bottom, b[1]],
      [b[0], tb, b[1]],
      [a[0], ta, a[1]],
      out,
      uv ? [uv(along, bottom), uv(along + len, bottom), uv(along + len, tb), uv(along, ta)] : undefined,
    )
    along += len
  }
}

/** Mitered cross-sections for paths with distinct consecutive points and no reversals. */
export function pathEdges(path: readonly Pt[], half: number): [Pt, Pt][] {
  const normal = ([ax, az]: Pt, [bx, bz]: Pt): Pt => {
    const length = Math.hypot(bx - ax, bz - az)
    return [(bz - az) / length, (ax - bx) / length]
  }
  return path.map(([x, z], i) => {
    const before = normal(path[Math.max(0, i - 1)], path[Math.max(1, i)])
    const after = i + 1 < path.length ? normal(path[i], path[i + 1]) : before
    const scale = half / (1 + before[0] * after[0] + before[1] * after[1])
    const dx = (before[0] + after[0]) * scale
    const dz = (before[1] + after[1]) * scale
    return [[x + dx, z + dz], [x - dx, z - dz]]
  })
}

/** A ribbon along a polyline at a constant height or a grade sampled at each vertex. */
export function ribbon(g: Geo, pts: readonly Pt[], w: number, y: number | ((z: number) => number), off = 0) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]
    const [bx, bz] = pts[i + 1]
    const len = Math.hypot(bx - ax, bz - az)
    if (len < 1e-3) continue
    const nx = (bz - az) / len
    const nz = -(bx - ax) / len
    const l = off - w / 2
    const r = off + w / 2
    const ay = typeof y === 'number' ? y : y(az), by = typeof y === 'number' ? y : y(bz)
    g.quad([ax + nx * l, ay, az + nz * l], [bx + nx * l, by, bz + nz * l], [bx + nx * r, by, bz + nz * r], [ax + nx * r, ay, az + nz * r], [0, 1, 0])
  }
}

/** Dashes along a polyline: `on` metres painted, `gap` metres bare. */
export function dashes(pts: readonly Pt[], on: number, gap: number): Pt[][] {
  const out: Pt[][] = []
  let phase = 0
  let cur: Pt[] | null = null
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]
    const [bx, bz] = pts[i + 1]
    const len = Math.hypot(bx - ax, bz - az)
    let t = 0
    while (t < len) {
      const inDash = phase < on
      const left = inDash ? on - phase : on + gap - phase
      const step = Math.min(left, len - t)
      const p0: Pt = [ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len]
      const p1: Pt = [ax + ((bx - ax) * (t + step)) / len, az + ((bz - az) * (t + step)) / len]
      if (inDash) {
        cur ??= [p0]
        cur.push(p1)
      } else if (cur) {
        out.push(cur)
        cur = null
      }
      t += step
      phase = (phase + step) % (on + gap)
      if (phase === 0 && cur) {
        out.push(cur)
        cur = null
      }
    }
  }
  if (cur) out.push(cur)
  return out
}
