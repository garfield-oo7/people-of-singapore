import { active, walkRectOf, type DistrictDef } from './districts/active'

// Walkability grid + A* over the district, for "take me to them".

export const NAV_CELL = 0.75
const INFLATE = 0.45

type Grid = { cells: Uint8Array; x: number; z: number; cols: number; rows: number; maxX: number; maxZ: number }
const grids = new Map<string, Grid>()
const cellX = (g: Grid, x: number) => Math.floor((x - g.x) / NAV_CELL)
const cellZ = (g: Grid, z: number) => Math.floor((z - g.z) / NAV_CELL)

export function buildWalkGrid(district: DistrictDef): Grid {
  const { minX, minZ, maxX, maxZ } = walkRectOf(district)
  const cols = Math.ceil((maxX - minX) / NAV_CELL),
    rows = Math.ceil((maxZ - minZ) / NAV_CELL)
  const g = { cells: new Uint8Array(rows * cols), x: minX, z: minZ, cols, rows, maxX, maxZ }
  for (const b of district.colliders) {
    if (b.min[1] > 1.6 || b.max[1] < 0.3) continue
    const i0 = Math.max(0, cellX(g, b.min[0] - INFLATE))
    const i1 = Math.min(cols - 1, cellX(g, b.max[0] + INFLATE))
    const j0 = Math.max(0, cellZ(g, b.min[2] - INFLATE))
    const j1 = Math.min(rows - 1, cellZ(g, b.max[2] + INFLATE))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g.cells[j * cols + i] = 1
  }
  // A map destination must belong to the public streets reached from spawn.
  // Furniture and angled footprints can enclose a handful of otherwise empty cells.
  const spawn = nearestFree(g,cellX(g,district.spawn.x),cellZ(g,district.spawn.z))
  if (spawn) keepConnected(g,spawn[1]*cols+spawn[0])
  return g
}
const free = (g: Grid, i: number, j: number) => i >= 0 && j >= 0 && i < g.cols && j < g.rows && g.cells[j * g.cols + i] === 0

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

function keepConnected(g: Grid, start: number) {
  const queue = new Int32Array(g.cells.length)
  queue[0] = start
  g.cells[start] = 2
  let tail = 1
  const visit = (i: number) => {
    if (g.cells[i] !== 0) return
    g.cells[i] = 2
    queue[tail++] = i
  }
  for (let head=0; head<tail; head++) {
    const i=queue[head]
    if (i%g.cols) visit(i-1)
    if (i%g.cols<g.cols-1) visit(i+1)
    if (i>=g.cols) visit(i-g.cols)
    if (i+g.cols<g.cells.length) visit(i+g.cols)
  }
  for (let i=0; i<g.cells.length; i++) g.cells[i]=g.cells[i]===2 ? 0 : 1
}

function lineOfSight(g: Grid, ax: number, az: number, bx: number, bz: number) {
  const d = Math.hypot(bx - ax, bz - az)
  const steps = Math.ceil(d / (NAV_CELL * 0.4))
  for (let k = 1; k < steps; k++) {
    const t = k / steps
    if (!free(g, cellX(g, ax + (bx - ax) * t), cellZ(g, az + (bz - az) * t))) return false
  }
  return true
}

/** Grid A* (8-way, no corner cutting) + line-of-sight smoothing. Returns world XZ waypoints. */
export function findPath(fx: number, fz: number, tx: number, tz: number): [number, number][] | null {
  let g = grids.get(active.def.id)
  if (!g) grids.set(active.def.id, (g = buildWalkGrid(active.def)))
  const N = g.cols
  const s = nearestFree(g, cellX(g, fx), cellZ(g, fz))
  const e = nearestFree(g, cellX(g, tx), cellZ(g, tz))
  if (!s || !e) return null
  const start = s[1] * N + s[0]
  const goal = e[1] * N + e[0]

  const gScore = new Float32Array(g.cells.length).fill(Infinity)
  const came = new Int32Array(g.cells.length).fill(-1)
  const closed = new Uint8Array(g.cells.length)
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
  for (let c = goal; c !== -1; c = came[c])
    raw.push([Math.min(g.maxX, g.x + ((c % N) + 0.5) * NAV_CELL), Math.min(g.maxZ, g.z + (Math.floor(c / N) + 0.5) * NAV_CELL)])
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
