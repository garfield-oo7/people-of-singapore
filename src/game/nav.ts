import { active, getDistrict, type DistrictDef } from './districts/active'
import type { DistrictId } from './districts/registry'

// Walkability grid + A* over the district, for "take me there".

const CELL = 0.75
const INFLATE = 0.45
/** How far from a place (m) its approach point may be: a shop deep inside a tower still has a door on the street. */
const REACH = 30

/**
 * One district's grid: `n` × `n` cells covering its ±`half` walkable square. `cells` is 1 where a
 * collider blocks; `reach` is 1 on the free cells you can walk to from the district's spawn.
 */
type Grid = { cells: Uint8Array; reach: Uint8Array; half: number; n: number }
const grids = new Map<DistrictId, Grid>()

function build(def: DistrictDef): Grid {
  const half = def.bounds
  const n = Math.ceil((half * 2) / CELL)
  const g: Grid = { cells: new Uint8Array(n * n), reach: new Uint8Array(n * n), half, n }
  for (const b of def.colliders) {
    if (b.min[1] > 1.6 || b.max[1] < 0.3) continue
    const i0 = Math.max(0, cell(g, b.min[0] - INFLATE))
    const i1 = Math.min(n - 1, cell(g, b.max[0] + INFLATE))
    const j0 = Math.max(0, cell(g, b.min[2] - INFLATE))
    const j1 = Math.min(n - 1, cell(g, b.max[2] + INFLATE))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g.cells[j * n + i] = 1
  }
  // flood the free cells reachable from the spawn (4-way, so it never squeezes between diagonal corners)
  const s = nearestFree(g, cell(g, def.spawn.x), cell(g, def.spawn.z))
  if (s) {
    const queue = [s[1] * n + s[0]]
    g.reach[queue[0]] = 1
    while (queue.length) {
      const c = queue.pop()!
      const i = c % n
      const j = (c - i) / n
      for (const [di, dj] of STEPS4) {
        if (!free(g, i + di, j + dj)) continue
        const k = (j + dj) * n + i + di
        if (g.reach[k]) continue
        g.reach[k] = 1
        queue.push(k)
      }
    }
  }
  return g
}

const STEPS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

function gridOf(def: DistrictDef): Grid {
  let g = grids.get(def.id)
  if (!g) grids.set(def.id, (g = build(def)))
  return g
}

const cell = (g: Grid, v: number) => Math.floor((v + g.half) / CELL)
const center = (g: Grid, i: number) => -g.half + (i + 0.5) * CELL
const free = (g: Grid, i: number, j: number) => i >= 0 && j >= 0 && i < g.n && j < g.n && g.cells[j * g.n + i] === 0

function nearestFree(g: Grid, i: number, j: number): [number, number] | null {
  if (free(g, i, j)) return [i, j]
  for (let r = 1; r < 8; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
        if (free(g, i + di, j + dj)) return [i + di, j + dj]
      }
  return null
}

function lineOfSight(g: Grid, ax: number, az: number, bx: number, bz: number) {
  const d = Math.hypot(bx - ax, bz - az)
  const steps = Math.ceil(d / (CELL * 0.4))
  for (let k = 1; k < steps; k++) {
    const t = k / steps
    if (!free(g, cell(g, ax + (bx - ax) * t), cell(g, az + (bz - az) * t))) return false
  }
  return true
}

const approaches = new Map<string, readonly [number, number] | null>()

/**
 * Where you walk to reach (x, z) in `district`: the point itself when you can stand there, else the
 * nearest spot within REACH that you can walk to from the district's spawn (the pavement outside a
 * shop inside a tower). null when there is none: outside the district, unbuilt, or walled off.
 */
export function approach(district: DistrictId, x: number, z: number): readonly [number, number] | null {
  const key = `${district}:${x}:${z}`
  if (approaches.has(key)) return approaches.get(key)!
  const def = getDistrict(district) as DistrictDef | undefined
  let out: readonly [number, number] | null = null
  if (def && Math.abs(x) <= def.bounds && Math.abs(z) <= def.bounds) {
    const g = gridOf(def)
    const ci = Math.min(g.n - 1, cell(g, x))
    const cj = Math.min(g.n - 1, cell(g, z))
    const ok = (i: number, j: number) => i >= 0 && j >= 0 && i < g.n && j < g.n && g.reach[j * g.n + i] === 1
    if (ok(ci, cj)) out = [x, z]
    else {
      // rings outward; keep the nearest reachable cell centre in the first ring that has one
      let best = Infinity
      for (let r = 1; r * CELL <= REACH && !out; r++)
        for (let dj = -r; dj <= r; dj++)
          for (let di = -r; di <= r; di++) {
            if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !ok(ci + di, cj + dj)) continue
            const px = center(g, ci + di)
            const pz = center(g, cj + dj)
            const d = Math.hypot(px - x, pz - z)
            if (d < best && d <= REACH) [best, out] = [d, [px, pz]]
          }
    }
  }
  approaches.set(key, out)
  return out
}

/** Grid A* (8-way, no corner cutting) + line-of-sight smoothing. Returns world XZ waypoints. */
export function findPath(fx: number, fz: number, tx: number, tz: number): [number, number][] | null {
  const g = gridOf(active.def)
  const N = g.n
  const s = nearestFree(g, cell(g, fx), cell(g, fz))
  const e = nearestFree(g, cell(g, tx), cell(g, tz))
  if (!s || !e) return null
  const start = s[1] * N + s[0]
  const goal = e[1] * N + e[0]

  const gScore = new Float32Array(N * N).fill(Infinity)
  const came = new Int32Array(N * N).fill(-1)
  const closed = new Uint8Array(N * N)
  const heap: [number, number][] = [] // [f, idx]
  const push = (f: number, idx: number) => {
    heap.push([f, idx])
    let c = heap.length - 1
    while (c > 0) {
      const p = (c - 1) >> 1
      if (heap[p][0] <= heap[c][0]) break
      ;[heap[p], heap[c]] = [heap[c], heap[p]]
      c = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let c = 0
      for (;;) {
        const l = c * 2 + 1
        const r = l + 1
        let m = c
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === c) break
        ;[heap[m], heap[c]] = [heap[c], heap[m]]
        c = m
      }
    }
    return top
  }
  const h = (idx: number) => {
    const dx = Math.abs((idx % N) - e[0])
    const dz = Math.abs(Math.floor(idx / N) - e[1])
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)
  }

  gScore[start] = 0
  push(h(start), start)
  while (heap.length) {
    const [, cur] = pop()
    if (cur === goal) break
    if (closed[cur]) continue
    closed[cur] = 1
    const ci = cur % N
    const cj = Math.floor(cur / N)
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ni = ci + di
        const nj = cj + dj
        if (!free(g, ni, nj)) continue
        if (di && dj && (!free(g, ci + di, cj) || !free(g, ci, cj + dj))) continue
        const n = nj * N + ni
        const cost = gScore[cur] + (di && dj ? Math.SQRT2 : 1)
        if (cost < gScore[n]) {
          gScore[n] = cost
          came[n] = cur
          push(cost + h(n), n)
        }
      }
  }
  if (came[goal] === -1 && goal !== start) return null

  const raw: [number, number][] = []
  for (let c = goal; c !== -1; c = came[c]) raw.push([center(g, c % N), center(g, Math.floor(c / N))])
  raw.reverse()
  raw[0] = [fx, fz]

  // string-pull: keep only the corners we actually need
  const out: [number, number][] = [raw[0]]
  let a = 0
  while (a < raw.length - 1) {
    let b = raw.length - 1
    while (b > a + 1 && !lineOfSight(g, raw[a][0], raw[a][1], raw[b][0], raw[b][1])) b--
    out.push(raw[b])
    a = b
  }
  return out
}
