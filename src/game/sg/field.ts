import type { WalkRect } from '../../../shared/net/config'
import type { OsmRoad, Pt } from './osm'

export function pathBounds(path: readonly Pt[], padding = 0) {
  const xs = path.map(p => p[0]), zs = path.map(p => p[1])
  return { minX: Math.min(...xs) - padding, maxX: Math.max(...xs) + padding,
    minZ: Math.min(...zs) - padding, maxZ: Math.max(...zs) + padding }
}

// One signed-distance field over the carriageways drives the street: the pavement mesh and its kerb
// (the zero contour), paint clipping at junctions, ground height and footstep surfaces.
// d < 0 on a carriageway, d > 0 on the pavement. Carriageways blend with a smooth minimum, so
// junction corners get real kerb radii and parallel one-way carriageways fuse into one road.

export type FieldWindow = { firstCol: number; lastCol: number; firstRow: number; lastRow: number }

export type Field = {
  x0: number
  z0: number
  cell: number
  cols: number
  rows: number
  d: Float32Array
}

/** Roads that sit at carriageway level (pedestrian streets and footways are paved at pavement level). */
export const isCarriageway = (r: OsmRoad) => r.kind !== 'footway' && r.kind !== 'pedestrian'

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return Math.hypot(px - ax - t * dx, pz - az - t * dz)
}

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

/**
 * The border of the sampled rectangle is forced to carriageway so every
 * pavement island closes into a loop inside the rectangle.
 */
export function roadField(roads: OsmRoad[], rect: WalkRect, cell = 0.4, k = 2.4): Field {
  const cols = Math.ceil((rect.maxX - rect.minX) / cell) + 1
  const rows = Math.ceil((rect.maxZ - rect.minZ) / cell) + 1
  const { minX: x0, minZ: z0 } = rect
  const d = new Float32Array(cols * rows).fill(99)
  for (const r of roads) {
    if (!isCarriageway(r)) continue
    const w = r.width / 2
    const reach = w + k + 1
    for (let s = 0; s < r.pts.length - 1; s++) {
      const [ax, az] = r.pts[s]
      const [bx, bz] = r.pts[s + 1]
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) / cell))
      const i1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx) + reach - x0) / cell))
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) / cell))
      const j1 = Math.min(rows - 1, Math.ceil((Math.max(az, bz) + reach - z0) / cell))
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const v = segDist(x0 + i * cell, z0 + j * cell, ax, az, bx, bz) - w
          const o = j * cols + i
          d[o] = smin(d[o], v, k)
        }
    }
  }
  for (let i = 0; i < cols; i++) d[i] = d[(rows - 1) * cols + i] = -1
  for (let j = 0; j < rows; j++) d[j * cols] = d[j * cols + cols - 1] = -1
  return { x0, z0, cell, cols, rows, d }
}

/** Bilinear sample. Outside the field counts as carriageway. */
export function sample(f: Field, x: number, z: number) {
  const fx = (x - f.x0) / f.cell
  const fz = (z - f.z0) / f.cell
  const i = Math.floor(fx)
  const j = Math.floor(fz)
  if (i < 0 || j < 0 || i >= f.cols - 1 || j >= f.rows - 1) return -1
  const tx = fx - i
  const tz = fz - j
  const o = j * f.cols + i
  const a = f.d[o] + (f.d[o + 1] - f.d[o]) * tx
  const b = f.d[o + f.cols] + (f.d[o + f.cols + 1] - f.d[o + f.cols]) * tx
  return a + (b - a) * tz
}

/**
 * The zero contour as closed loops (marching squares, saddles split by the cell centre),
 * each simplified to `eps` metres. Pavement islands come out as loops with positive area
 * (counter-clockwise in x/z), holes inside them as negative.
 */
export function contours(f: Field, eps = 0.06, window?: FieldWindow): Pt[][] {
  const { cols, rows, d, cell, x0, z0 } = f
  const at = (i: number, j: number) => d[j * cols + i]
  // a crossing on grid edge h(i,j) = (i,j)-(i+1,j) or v(i,j) = (i,j)-(i,j+1)
  const point = (key: number): Pt => {
    const vert = key % 2
    const idx = (key - vert) / 2
    const i = idx % cols
    const j = (idx - i) / cols
    const a = at(i, j)
    const b = vert ? at(i, j + 1) : at(i + 1, j)
    const t = a / (a - b)
    return vert ? [x0 + i * cell, z0 + (j + t) * cell] : [x0 + (i + t) * cell, z0 + j * cell]
  }
  const H = (i: number, j: number) => (j * cols + i) * 2
  const V = (i: number, j: number) => (j * cols + i) * 2 + 1
  // oriented links (next[from] = to), so pavement islands wind counter-clockwise
  const next = new Map<number, number>()
  const lastRow = window?.lastRow ?? rows - 1, lastCol = window?.lastCol ?? cols - 1
  for (let j = window?.firstRow ?? 0; j < lastRow; j++)
    for (let i = window?.firstCol ?? 0; i < lastCol; i++) {
      const a = at(i, j) > 0 ? 1 : 0 // (i, j)
      const b = at(i + 1, j) > 0 ? 1 : 0 // (i+1, j)
      const c = at(i + 1, j + 1) > 0 ? 1 : 0 // (i+1, j+1)
      const e = at(i, j + 1) > 0 ? 1 : 0 // (i, j+1)
      const code = a | (b << 1) | (c << 2) | (e << 3)
      if (code === 0 || code === 15) continue
      const top = H(i, j)
      const right = V(i + 1, j)
      const bottom = H(i, j + 1)
      const left = V(i, j)
      const link = (p: number, q: number) => next.set(q, p)
      switch (code) {
        case 1: link(left, top); break
        case 2: link(top, right); break
        case 3: link(left, right); break
        case 4: link(right, bottom); break
        case 6: link(top, bottom); break
        case 7: link(left, bottom); break
        case 8: link(bottom, left); break
        case 9: link(bottom, top); break
        case 11: link(bottom, right); break
        case 12: link(right, left); break
        case 13: link(right, top); break
        case 14: link(top, left); break
        case 5:
        case 10: {
          const mid = (at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1)) / 4 > 0
          if (code === 5) {
            if (mid) (link(left, bottom), link(right, top))
            else (link(left, top), link(right, bottom))
          } else {
            if (mid) (link(top, left), link(bottom, right))
            else (link(top, right), link(bottom, left))
          }
          break
        }
      }
    }
  const loops: Pt[][] = []
  const seen = new Set<number>()
  for (const start of next.keys()) {
    if (seen.has(start)) continue
    const ring: Pt[] = []
    let k: number | undefined = start
    while (k !== undefined && !seen.has(k)) {
      seen.add(k)
      ring.push(point(k))
      k = next.get(k)
    }
    if (ring.length >= 4) loops.push(simplifyRing(ring, eps))
  }
  return loops
}

export const ringArea = (p: Pt[]) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2

function lineDist(p: Pt, a: Pt, b: Pt) {
  return segDist(p[0], p[1], a[0], a[1], b[0], b[1])
}

function simplifyLine(p: Pt[], eps: number): Pt[] {
  if (p.length < 3) return p
  let best = 0
  let at = 0
  for (let i = 1; i < p.length - 1; i++) {
    const d = lineDist(p[i], p[0], p[p.length - 1])
    if (d > best) (best = d), (at = i)
  }
  if (best <= eps) return [p[0], p[p.length - 1]]
  return [...simplifyLine(p.slice(0, at + 1), eps).slice(0, -1), ...simplifyLine(p.slice(at), eps)]
}

export function simplifyRing(p: Pt[], eps: number): Pt[] {
  if (p.length < 5) return p
  const half = Math.floor(p.length / 2)
  const a = simplifyLine(p.slice(0, half + 1), eps)
  const b = simplifyLine([...p.slice(half), p[0]], eps)
  const out = [...a.slice(0, -1), ...b.slice(0, -1)]
  return out.length >= 3 ? out : p
}

export function insidePoly(x: number, z: number, poly: readonly Pt[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** Group loops into islands: each positive loop with the negative loops inside it. */
export function islands(loops: Pt[][]): { outer: Pt[]; holes: Pt[][] }[] {
  const outers = loops.filter((l) => ringArea(l) > 0).map((outer) => ({ outer, holes: [] as Pt[][] }))
  for (const h of loops) {
    if (ringArea(h) >= 0) continue
    const host = outers.find((o) => insidePoly(h[0][0], h[0][1], o.outer))
    host?.holes.push(h)
  }
  return outers
}

/** Turn pavement islands smaller than `minArea` m² back into road (slivers between carriageways). */
export function fillSlivers(f: Field, minArea: number) {
  const { cols, rows, d } = f
  const seen = new Uint8Array(cols * rows)
  const limit = minArea / (f.cell * f.cell)
  for (let start = 0; start < cols * rows; start++) {
    if (seen[start] || d[start] <= 0) continue
    // flood the 4-connected pavement component; small ones go back to road
    const comp = [start]
    seen[start] = 1
    for (let k = 0; k < comp.length; k++) {
      const o = comp[k]
      const i = o % cols
      for (const q of [i > 0 ? o - 1 : -1, i < cols - 1 ? o + 1 : -1, o - cols, o + cols]) {
        if (q < 0 || q >= cols * rows || seen[q] || d[q] <= 0) continue
        seen[q] = 1
        comp.push(q)
      }
    }
    if (comp.length <= limit) for (const o of comp) d[o] = -0.05
  }
  return f
}
