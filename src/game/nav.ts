import { WALK_RECT, inWalk, type RoomDistrict } from '@shared/net/config'
import { active, getDistrict, type DistrictDef } from './districts/active'
import type { DistrictId } from './districts/registry'

// Walkability grid + A* over the district, for "take me there".

const CELL = 0.75
export { CELL as NAV_CELL }
const INFLATE = 0.45
/** How far from a place (m) its approach point may be: a shop deep inside a tower still has a door on the street. */
const REACH = 30

/**
 * One district's grid: `nx` × `nz` cells from (`x0`, `z0`) over its walkable window (WALK_RECT).
 * `cells` is 1 where a collider blocks; `reach` is 1 on the free cells you can walk to from the spawn.
 */
type Grid = { cells: Uint8Array; reach: Uint8Array; x0: number; z0: number; nx: number; nz: number }
const grids = new Map<DistrictId, Grid>()

function build(def: DistrictDef): Grid {
  const r = WALK_RECT[def.id as RoomDistrict]
  const nx = Math.ceil((r.maxX - r.minX) / CELL)
  const nz = Math.ceil((r.maxZ - r.minZ) / CELL)
  const g: Grid = { cells: new Uint8Array(nx * nz), reach: new Uint8Array(nx * nz), x0: r.minX, z0: r.minZ, nx, nz }
  for (const b of def.colliders) {
    if (b.min[1] > 1.6 || b.max[1] < 0.3) continue
    const i0 = Math.max(0, cellX(g, b.min[0] - INFLATE))
    const i1 = Math.min(nx - 1, cellX(g, b.max[0] + INFLATE))
    const j0 = Math.max(0, cellZ(g, b.min[2] - INFLATE))
    const j1 = Math.min(nz - 1, cellZ(g, b.max[2] + INFLATE))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g.cells[j * nx + i] = 1
  }
  // flood the free cells reachable from the spawn (4-way, so it never squeezes between diagonal corners)
  const s = nearestFree(g, cellX(g, def.spawn.x), cellZ(g, def.spawn.z))
  if (s) {
    const queue = [s[1] * nx + s[0]]
    g.reach[queue[0]] = 1
    while (queue.length) {
      const c = queue.pop()!
      const i = c % nx
      const j = (c - i) / nx
      for (const [di, dj] of STEPS4) {
        if (!free(g, i + di, j + dj)) continue
        const k = (j + dj) * nx + i + di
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

const cellX = (g: Grid, x: number) => Math.floor((x - g.x0) / CELL)
const cellZ = (g: Grid, z: number) => Math.floor((z - g.z0) / CELL)
const centerX = (g: Grid, i: number) => g.x0 + (i + 0.5) * CELL
const centerZ = (g: Grid, j: number) => g.z0 + (j + 0.5) * CELL
const inGrid = (g: Grid, i: number, j: number) => i >= 0 && j >= 0 && i < g.nx && j < g.nz
const free = (g: Grid, i: number, j: number) => inGrid(g, i, j) && g.cells[j * g.nx + i] === 0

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
    if (!free(g, cellX(g, ax + (bx - ax) * t), cellZ(g, az + (bz - az) * t))) return false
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
  if (def && district in WALK_RECT && inWalk(district as RoomDistrict, x, z)) {
    const g = gridOf(def)
    const ci = Math.min(g.nx - 1, cellX(g, x))
    const cj = Math.min(g.nz - 1, cellZ(g, z))
    const ok = (i: number, j: number) => inGrid(g, i, j) && g.reach[j * g.nx + i] === 1
    if (ok(ci, cj)) out = [x, z]
    else {
      // rings outward; keep the nearest reachable cell centre in the first ring that has one
      let best = Infinity
      for (let r = 1; r * CELL <= REACH && !out; r++)
        for (let dj = -r; dj <= r; dj++)
          for (let di = -r; di <= r; di++) {
            if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !ok(ci + di, cj + dj)) continue
            const px = centerX(g, ci + di)
            const pz = centerZ(g, cj + dj)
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
  const N = g.nx // row width
  const s = nearestFree(g, cellX(g, fx), cellZ(g, fz))
  const e = nearestFree(g, cellX(g, tx), cellZ(g, tz))
  if (!s || !e) return null
  const start = s[1] * N + s[0]
  const goal = e[1] * N + e[0]

  const size = g.nx * g.nz
  const gScore = new Float32Array(size).fill(Infinity)
  const came = new Int32Array(size).fill(-1)
  const closed = new Uint8Array(size)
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
  for (let c = goal; c !== -1; c = came[c]) raw.push([centerX(g, c % N), centerZ(g, Math.floor(c / N))])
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

/**
 * The walk from (fx, fz) to (tx, tz): the grid path, which ends on the open cell nearest the target,
 * then a last straight step to the target itself (someone against a wall can be out of reach of that
 * cell; collisions slide you along). Walled off: straight there.
 */
export function routeTo(fx: number, fz: number, tx: number, tz: number): [number, number][] {
  const path = findPath(fx, fz, tx, tz) ?? [[fx, fz]]
  const [ex, ez] = path[path.length - 1]
  if (Math.hypot(ex - tx, ez - tz) > 0.5) path.push([tx, tz])
  return path
}

export function buildWalkGrid(def: DistrictDef) {
  const grid = build(def)
  return { cells: grid.cells, cols: grid.nx, rows: grid.nz }
}
