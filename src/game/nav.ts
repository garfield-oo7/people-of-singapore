import { inWalk } from '../../shared/net/config'
import { active, getDistrict, walkRectOf, type DistrictDef } from './districts/active'
import type { DistrictId } from './districts/registry'

// Shared pedestrian grid for map destinations, trips and wanderers.

export const NAV_CELL = 0.75
const INFLATE = 0.45
const APPROACH_RADIUS = 30

// Keep enclosed open ground distinct from solid buildings with public front doors.
const OPEN = 0
const SOLID = 1
const ISOLATED = 2
const VISITED = 3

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
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g.cells[j * cols + i] = SOLID
  }
  if (district.closedToTravel) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        if (district.closedToTravel(...center(g, i, j))) g.cells[j * cols + i] = ISOLATED
      }
    }
  }
  // A map destination must belong to the public streets reached from spawn.
  // Furniture and angled footprints can enclose a handful of otherwise empty cells.
  const spawn = nearestFree(g, cellX(g, district.spawn.x), cellZ(g, district.spawn.z))
  keepConnected(g, spawn && spawn[1] * cols + spawn[0])
  return g
}
const free = (g: Grid, i: number, j: number) => i >= 0 && j >= 0 && i < g.cols && j < g.rows && g.cells[j * g.cols + i] === OPEN

function nearestFree(g: Grid, i: number, j: number): [number, number] | null {
  if (i >= 0 && j >= 0 && i < g.cols && j < g.rows && g.cells[j * g.cols + i] === ISOLATED) return null
  if (free(g, i, j)) return [i, j]
  for (let r = 1; r < 8; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
        if (free(g, i + di, j + dj)) return [i + di, j + dj]
      }
  return null
}

function keepConnected(g: Grid, start: number | null) {
  const queue = new Int32Array(g.cells.length)
  let tail = 0
  const visit = (i: number) => {
    if (g.cells[i] !== OPEN) return
    g.cells[i] = VISITED
    queue[tail++] = i
  }
  if (start !== null) visit(start)
  for (let head = 0; head < tail; head++) {
    const i = queue[head]
    if (i % g.cols) visit(i - 1)
    if (i % g.cols < g.cols - 1) visit(i + 1)
    if (i >= g.cols) visit(i - g.cols)
    if (i + g.cols < g.cells.length) visit(i + g.cols)
  }
  for (let i = 0; i < g.cells.length; i++) {
    if (g.cells[i] === VISITED) g.cells[i] = OPEN
    else if (g.cells[i] === OPEN) g.cells[i] = ISOLATED
  }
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

function gridOf(district: DistrictDef): Grid {
  let grid = grids.get(district.id)
  if (!grid) grids.set(district.id, (grid = buildWalkGrid(district)))
  return grid
}

const center = (g: Grid, i: number, j: number): [number, number] => [
  Math.min(g.maxX, g.x + (i + 0.5) * NAV_CELL),
  Math.min(g.maxZ, g.z + (j + 0.5) * NAV_CELL),
]

const approaches = new Map<string, readonly [number, number] | null>()

/** A pin in a building can lead to its public pavement. Enclosed ground has no such approach. */
export function approach(district: DistrictId, x: number, z: number): readonly [number, number] | null {
  const def = getDistrict(district)
  if (!def || !inWalk(def.id, x, z)) return null
  const key = `${district}:${x}:${z}`
  if (approaches.has(key)) return approaches.get(key)!
  const g = gridOf(def)
  const ci = Math.min(g.cols - 1, cellX(g, x))
  const cj = Math.min(g.rows - 1, cellZ(g, z))
  const cell = g.cells[cj * g.cols + ci]
  let out: readonly [number, number] | null = null
  if (cell === OPEN) out = [x, z]
  if (cell === SOLID) {
    // An indoor pin can be up to 30 metres from its entrance. Only spawn-connected
    // pavement can be the endpoint. Keep the closest candidate in the first ring.
    let best = Infinity
    for (let r = 1; r * NAV_CELL <= APPROACH_RADIUS && !out; r++) {
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !free(g, i, j)) continue
          const p = center(g, i, j)
          const distance = Math.hypot(p[0] - x, p[1] - z)
          if (distance < best && distance <= APPROACH_RADIUS) {
            best = distance
            out = p
          }
        }
      }
    }
  }
  approaches.set(key, out)
  return out
}

/** The map and walk-to controls offer a destination exactly when it has a public approach. */
export const reachable = (district: DistrictId, x: number, z: number) => approach(district, x, z) !== null

// Precompute the four legal walking steps per public cell. Padding the neighbour
// table with zero lets the breadth-first search handle boundaries without division.
type SearchGrid = {
  steps: Int32Array
  queue: Int32Array
  parent: Int32Array
  region: Uint16Array
  links: Set<number>[]
  via: Int32Array
  corridor: Uint8Array
}
const searches = new WeakMap<Grid, SearchGrid>()
function searchGrid(g: Grid) {
  let scratch = searches.get(g)
  if (scratch) return scratch
  const size = g.cells.length
  const steps = new Int32Array(size * 4)
  for (let i = 0; i < size; i++) {
    if (g.cells[i] !== OPEN) continue
    const x = i % g.cols
    const j = i * 4
    if (x && g.cells[i - 1] === OPEN) steps[j] = i
    if (x + 1 < g.cols && g.cells[i + 1] === OPEN) steps[j + 1] = i + 2
    if (g.cells[i - g.cols] === OPEN) steps[j + 2] = i - g.cols + 1
    if (g.cells[i + g.cols] === OPEN) steps[j + 3] = i + g.cols + 1
  }
  // A region is one connected part of a 16-cell tile. Separate parts of the
  // same tile stay separate even when their bounding boxes touch.
  const queue = new Int32Array(size)
  const region = new Uint16Array(size)
  const links: Set<number>[] = [new Set()]
  const tileCols = Math.ceil(g.cols / 16)
  const tile = (i: number) => Math.floor(i % g.cols / 16) + tileCols * Math.floor(i / g.cols / 16)
  for (let i = 0; i < size; i++) {
    if (g.cells[i] !== OPEN || region[i]) continue
    const id = links.length
    links.push(new Set())
    const tileId = tile(i)
    queue[0] = i
    region[i] = id
    let tail = 1
    for (let head = 0; head < tail; head++) {
      const first = queue[head] * 4
      for (let k = first; k < first + 4; k++) {
        const cell = steps[k] - 1
        if (cell < 0) continue
        if (tile(cell) === tileId) {
          if (region[cell]) continue
          region[cell] = id
          queue[tail++] = cell
        } else if (region[cell]) {
          links[id].add(region[cell])
          links[region[cell]].add(id)
        }
      }
    }
  }
  scratch = { steps, queue, parent: new Int32Array(size + 1), region, links, via: new Int32Array(links.length), corridor: new Uint8Array(links.length) }
  searches.set(g, scratch)
  return scratch
}

/** Build walking data while the district scene mounts, before its first trip. */
export function prepareWalking(district: DistrictId) {
  searchGrid(gridOf(getDistrict(district)))
}

/** Cardinal grid path through connected regions, smoothed into clear walking segments. */
export function findPath(fx: number, fz: number, tx: number, tz: number): [number, number][] | null {
  const g = gridOf(active.def)
  const N = g.cols
  const s = nearestFree(g, cellX(g, fx), cellZ(g, fz))
  const e = nearestFree(g, cellX(g, tx), cellZ(g, tz))
  if (!s || !e) return null
  const start = s[1] * N + s[0]
  const goal = e[1] * N + e[0]
  const { steps, queue, parent, region, links, via, corridor } = searchGrid(g)
  // Plan the street corridor first, then search its actual walking cells.
  const firstRegion = region[start], lastRegion = region[goal]
  via.fill(0)
  queue[0] = firstRegion
  via[firstRegion] = -1
  let regionTail = 1
  for (let head = 0; head < regionTail && !via[lastRegion]; head++) {
    const here = queue[head]
    for (const next of links[here]) {
      if (via[next]) continue
      via[next] = here
      queue[regionTail++] = next
    }
  }
  if (!via[lastRegion]) return null
  corridor.fill(0)
  for (let i = lastRegion; i > 0; i = via[i]) corridor[i] = 1
  parent.fill(0)
  parent[start + 1] = -1
  parent[0] = -1
  queue[0] = start + 1
  let tail = 1
  for (let head = 0; head < tail && !parent[goal + 1]; head++) {
    const here = queue[head]
    const first = (here - 1) * 4
    for (let k = first; k < first + 4; k++) {
      const next = steps[k]
      if (parent[next] || !corridor[region[next - 1]]) continue
      parent[next] = here
      queue[tail++] = next
    }
  }
  if (!parent[goal + 1]) return null

  // The search queue is free. Reuse it for the path, ordered from goal to start.
  let last = -1
  for (let c = goal; c >= 0; c = parent[c + 1] - 1) queue[++last] = c
  let ax = fx, az = fz
  const out: [number, number][] = [[ax, az]]
  const visible = (index: number) => {
    const cell = queue[last - index]
    return lineOfSight(g, ax, az,
      Math.min(g.maxX, g.x + (cell % N + 0.5) * NAV_CELL),
      Math.min(g.maxZ, g.z + (Math.floor(cell / N) + 0.5) * NAV_CELL))
  }
  for (let a = 0; a < last;) {
    // Find a clear segment by doubling, then refine the first blocked span.
    let b = a + 1
    let limit = Math.min(last, a + 2)
    while (b < limit && visible(limit)) {
      b = limit
      limit = Math.min(last, a + 2 * (b - a))
    }
    while (limit - b > 1) {
      const mid = (limit + b) >>> 1
      if (visible(mid)) b = mid
      else limit = mid
    }
    const cell = queue[last - b]
    const waypoint = center(g, cell % N, Math.floor(cell / N))
    out.push(waypoint)
    ax = waypoint[0]
    az = waypoint[1]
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
