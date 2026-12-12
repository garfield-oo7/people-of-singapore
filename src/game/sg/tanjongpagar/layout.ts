import { C } from '@/lib/palette'
import { WALK_RECT, inWalk } from '@shared/net/config'
import { BASE, type AABB } from '../../layout'
import { fillSlivers, insidePoly, isCarriageway, pathBounds, roadField, sample } from '../field'
import type { OsmBuilding, OsmRoad, Pt } from '../osm'
import { TP_OSM } from './osm.generated'
import { GRILL_STOOLS, STONE_STOOLS, stoolsAround, tableBlock } from '../furniture'
import type { Seat } from '../../sit/seat'
import { eastShutters, extensionFinishes, frontageStreet, roofChecks, MODERNIST, MODERNIST_HEIGHT, PLAZA_DECK, TWO_STOREY, westFinishes } from './overrides'
import { SG } from '../palette'

// Tanjong Pagar Road between bus stops 05421 and 05429, from the Duxton Road back lane to the
// Tanjong Pagar Plaza void deck. Every footprint, kerb and stop position comes from OpenStreetMap
// (osm.generated.ts); this file reads that data into what the game needs.

const rect = WALK_RECT.tanjongpagar
// Carry the pavement past the walking edge so a shoulder camera still sees the street.
const apron = 22
export const streetRect = { minX: rect.minX - apron, maxX: rect.maxX + apron, minZ: rect.minZ - apron, maxZ: rect.maxZ + apron }
export const inStreetField = ([x, z]: Pt, margin: number) =>
  x > streetRect.minX + margin && x < streetRect.maxX - margin && z > streetRect.minZ + margin && z < streetRect.maxZ - margin

// Pavement islands up to 80 m² go back to road. That covers the two thin islands left between Tanjong Pagar Road's
// one-way ways: OSM maps no divider there and the crossing south of them has no refuge island
// (n2601329608 crossing:island=no).
export const field = fillSlivers(roadField(TP_OSM.roads, streetRect), 80)
export const curb = (x: number, z: number) => sample(field, x, z)

/** Five-foot way depth, ground-floor height and upper-floor height of a shophouse (m). */
export const ARC = 2.1
export const GF = 4.2
export const UF = 3.5

const roadsByName = new Map<string, OsmRoad[]>()
for (const r of TP_OSM.roads) if (r.name) roadsByName.set(r.name, [...(roadsByName.get(r.name) ?? []), r])

export function distToRoad(x: number, z: number, r: OsmRoad) {
  let best = Infinity
  for (let i = 0; i < r.pts.length - 1; i++) {
    const [ax, az] = r.pts[i]
    const [bx, bz] = r.pts[i + 1]
    const dx = bx - ax
    const dz = bz - az
    const l2 = dx * dx + dz * dz
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz))
  }
  return best
}

// Clip lawns to the pavement and keep the mapped park paths paved. Footsteps
// and the one-metre lawn mesh use the same signed margin at their sample point.
export const lawns = TP_OSM.areas.flatMap(area => {
  const x0 = Math.max(streetRect.minX, Math.floor(Math.min(...area.poly.map(p=>p[0])))-1)
  const z0 = Math.max(streetRect.minZ, Math.floor(Math.min(...area.poly.map(p=>p[1])))-1)
  const cols = Math.min(streetRect.maxX,Math.ceil(Math.max(...area.poly.map(p=>p[0])))+1)-x0+1
  const rows = Math.min(streetRect.maxZ,Math.ceil(Math.max(...area.poly.map(p=>p[1])))+1)-z0+1
  if (cols<3 || rows<3) return []
  const paths = TP_OSM.roads.filter(r => !isCarriageway(r) &&
    r.pts.some(([x,z])=>x>=x0-8 && x<=x0+cols+8 && z>=z0-8 && z<=z0+rows+8))
  return [{ poly: area.poly, x0,z0,cols,rows,paths }]
})
export function lawnMargin(lawn: typeof lawns[number], x:number, z:number) {
  if(x<lawn.x0 || z<lawn.z0 || x>lawn.x0+lawn.cols || z>lawn.z0+lawn.rows || !insidePoly(x,z,lawn.poly)) return -0.5
  let margin = curb(x,z)-0.5
  for(const path of lawn.paths) margin = Math.min(margin,distToRoad(x,z,path)-path.width/2)
  return Math.min(0.5,margin)
}

const carriageways = TP_OSM.roads.filter(isCarriageway).map(road => ({
  road, bounds: pathBounds(road.pts, road.width / 2 + 1e-9),
}))

/** The road (carriageway) nearest a point, within `max` metres. */
export function nearestRoad(x: number, z: number, max = 12) {
  let best: OsmRoad | null = null
  let bd = max
  for (const { road, bounds } of carriageways) {
    const reach = Math.max(0, bd)
    if (x < bounds.minX - reach || x > bounds.maxX + reach || z < bounds.minZ - reach || z > bounds.maxZ + reach) continue
    const d = distToRoad(x, z, road) - road.width / 2
    if (d < bd) (bd = d), (best = road)
  }
  return best
}

// --- shophouse frontages -----------------------------------------------------------------------

/**
 * A shophouse seen from its street. The facade frame has its origin at one front corner, +X running
 * along the front to the other corner and +Z pointing out to the street, so kit pieces placed at
 * (x, y, z) in it read like a facade elevation.
 */
export type Frontage = {
  b: OsmBuilding
  /** front corner the frame starts at, and the frame's yaw */
  o: Pt
  yaw: number
  /** unit vectors in world x/z: along the facade, and out to the street */
  ux: Pt
  out: Pt
  width: number
  depth: number
  /** full kit facade, arcade and colliders (it faces a walkable street) */
  hero: boolean
  detailedKit: boolean
  eave: number
  /** palette picks, stable per building */
  wall: string
  trim: string
  shutter: string
  seed: number
}

const WALLS = [C.WALL_WHITE, C.WALL_BUTTER, C.WALL_MINT, C.WALL_POWDER, C.WALL_SALMON, C.WALL_PINK, C.WALL_BUTTER, C.WALL_WHITE, C.WALL_MINT]
/** Timber louvres: deep green, teal-blue, oxblood, natural wood. */
export const SHUTTERS = [C.RAIL_GREEN, SG.PERANAKAN_TEAL, SG.OXBLOOD, C.WOOD]

const hash = (n: number) => {
  let h = n | 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  return (h ^ (h >>> 16)) >>> 0
}

export const inWindow = (x: number, z: number, pad = 0) => inWalk('tanjongpagar', x, z, pad)

function frontage(b: OsmBuilding): Frontage {
  const p = b.poly
  const street = frontageStreet.get(b.id) ?? b.street
  const named = street ? roadsByName.get(street) ?? [] : []
  let best = -Infinity
  let bi = 0
  for (let i = 0; i < p.length; i++) {
    const [ax, az] = p[i]
    const [bx, bz] = p[(i + 1) % p.length]
    const len = Math.hypot(bx - ax, bz - az)
    if (len < 1.5) continue
    const ox = (bz - az) / len
    const oz = -(bx - ax) / len
    const mx = (ax + bx) / 2 + ox * 3
    const mz = (az + bz) / 2 + oz * 3
    const onStreet = curb(mx, mz) < 3 ? 1 : 0.15
    const score = named.length
      ? -Math.min(...named.map((r) => distToRoad(mx, mz, r)))
      : len * onStreet
    if (score > best) (best = score), (bi = i)
  }
  const a = p[bi]
  const e = p[(bi + 1) % p.length]
  const width = Math.hypot(e[0] - a[0], e[1] - a[1])
  // the frame runs from the edge's end back to its start, so local +Z is outward (the ring is CCW)
  const ux: Pt = [(a[0] - e[0]) / width, (a[1] - e[1]) / width]
  const out: Pt = [-ux[1], ux[0]]
  let depth = 0
  for (const q of p) depth = Math.max(depth, -((q[0] - e[0]) * out[0] + (q[1] - e[1]) * out[1]))
  const mid: Pt = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2]
  const h = hash(b.id)
  const finish = westFinishes.get(b.id) ?? extensionFinishes.get(b.id)
  const no = Number(b.no)
  const detailedKit = b.street === 'Tanjong Pagar Road' && (mid[1] >= -78 && mid[1] <= 34)
    || b.street === 'Craig Road' && no <= 8
  const checkedRoof = roofChecks.get(b.id)
  const east = b.street === 'Tanjong Pagar Road' && out[0] < -0.5
  return {
    b,
    detailedKit,
    o: e,
    yaw: Math.atan2(-ux[1], ux[0]),
    ux,
    out,
    width,
    depth,
    hero: inWindow(mid[0], mid[1], 8) || b.id === 172815268,
    eave: b.id === MODERNIST ? MODERNIST_HEIGHT : checkedRoof !== undefined ? checkedRoof - Math.min((depth > 13 && b.levels > 1 ? Math.min(12, Math.max(8, depth * 0.55)) : depth) * 0.21, 3) : GF + (b.levels - 1) * UF,
    wall: finish?.[0] ?? (east || b.street === 'Tras Street' || b.street === 'Duxton Road' ? C.WALL_WHITE : WALLS[h % WALLS.length]),
    trim: east ? C.WALL_WHITE : (h >>> 8) % 3 === 0 ? C.CONCRETE_WARM : C.WALL_WHITE,
    shutter: finish?.[1] ?? (east && eastShutters.get(Number(b.no)) || SHUTTERS[(h >>> 12) % SHUTTERS.length]),
    seed: h % 100000,
  }
}

export const SHOPHOUSES = TP_OSM.buildings.filter((b) => b.kind === 'shophouse').map((b) => frontage(b.id === TWO_STOREY ? { ...b, levels: 2 } : b))
export const HEROES = SHOPHOUSES.filter((f) => f.hero)

/** Depth of a point behind a frontage's front line (negative = out on the street). */
export const behind = (f: Frontage, x: number, z: number) => -((x - f.o[0]) * f.out[0] + (z - f.o[1]) * f.out[1])

// --- hand-placed: what OSM doesn't map ---------------------------------------------------------

const stop = (ref: string) => TP_OSM.busStops.find((s) => s.ref === ref)!
/** 05421 "After Craig Road" (west kerb) and 05429 "Before Craig Road" (east kerb). */
export const STOPS = [stop('05421'), stop('05429')]

/** Where Craig Road meets Tanjong Pagar Road: the east end of Craig Road. */
export const JUNCTION: Pt = (roadsByName.get('Craig Road') ?? []).flatMap((r) => r.pts).reduce((a, p) => (p[0] > a[0] && inWindow(p[0], p[1]) ? p : a), [-99, 0] as Pt)

/** The corner unit at Tanjong Pagar Road / Craig Road, opening onto Craig Road — the barbecue restaurant. */
export const BBQ_CORNER = HEROES.filter((f) => {
  const [cx, cz] = f.b.poly.reduce<Pt>((s, v) => [s[0] + v[0] / f.b.poly.length, s[1] + v[1] / f.b.poly.length], [0, 0])
  return cx < JUNCTION[0] && cz < JUNCTION[1]
}).reduce((a, f) => {
  const d = (q: Frontage) => Math.min(...q.b.poly.map((v) => Math.hypot(v[0] - JUNCTION[0], v[1] - JUNCTION[1])))
  return d(f) < d(a) ? f : a
})

/** The restaurant's side gable: the footprint edge across its frontage that faces the nearer road. */
export const CORNER_GABLE = (() => {
  const p = BBQ_CORNER.b.poly
  let best = { x: 0, z: 0, yaw: 0, w: 0, road: Infinity }
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]
    const w = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (w < 4 || Math.abs(((b[0] - a[0]) * BBQ_CORNER.ux[0] + (b[1] - a[1]) * BBQ_CORNER.ux[1]) / w) > 0.5) return
    const n: Pt = [(b[1] - a[1]) / w, -(b[0] - a[0]) / w] // outward: the footprint runs counter-clockwise
    const x = (a[0] + b[0]) / 2
    const z = (a[1] + b[1]) / 2
    const road = curb(x + n[0] * 3, z + n[1] * 3)
    if (road < best.road) best = { x: x + n[0] * 0.03, z: z + n[1] * 0.03, yaw: Math.atan2(n[0], n[1]), w, road }
  })
  return best
})()

/** Tanjong Pagar Plaza's slab on the west side of the road, nearest the junction, stands on a void deck. */
export const VOID_DECK = TP_OSM.buildings
  .filter((b) => b.kind === 'tower')
  .map((b) => ({ b, c: b.poly.reduce<Pt>((s, v) => [s[0] + v[0] / b.poly.length, s[1] + v[1] / b.poly.length], [0, 0]) }))
  .filter((p) => p.c[0] < JUNCTION[0] && p.c[1] > JUNCTION[1])
  .sort((p, q) => Math.hypot(p.c[0] - JUNCTION[0], p.c[1] - JUNCTION[1]) - Math.hypot(q.c[0] - JUNCTION[0], q.c[1] - JUNCTION[1]))[0].b
/** How deep the barbecue restaurant is open to walk in before its banquettes. */
// The narrow end of the irregular footprint is 5.3 m deep.
export const DINING_DEPTH = 5.15
const stallCount = Math.min(4, Math.max(2, Math.floor(BBQ_CORNER.width / 2.4)))
const stallBay = BBQ_CORNER.width / stallCount
export const BANQUETTES = Array.from({ length: stallCount }, (_, i) => ({
  along: (i + 0.5) * stallBay,
  width: stallBay - 0.2,
  depth: 1,
}))

export const VOID_H = 4.6
/** The lift lobby core, at the slab's centre. */
export const VOID_CORE: Pt = VOID_DECK.poly.reduce<Pt>((s, v) => [s[0] + v[0] / VOID_DECK.poly.length, s[1] + v[1] / VOID_DECK.poly.length], [0, 0])

export const TP_PORTAL = { x: -45, z: 33, face: Math.PI / 2 }

/** Kerb edges either side of Tanjong Pagar Road on a line of constant z. */
export function kerbsAt(z: number, x = 0): [number, number] {
  let x0 = x
  let x1 = x
  while (curb(x0 - 0.05, z) < 0 && x0 > x - 30) x0 -= 0.05
  while (curb(x1 + 0.05, z) < 0 && x1 < x + 30) x1 += 0.05
  return [x0, x1]
}

/**
 * The zebra crossing OSM maps in the window (Craig Road at the barbecue restaurant corner): its centre, the road
 * direction (u), and the distances along the normal (n) to either kerb.
 */
export const ZEBRAS = TP_OSM.crossings.filter(c => c.kind === 'zebra' && inWindow(c.x, c.z)).map(c => {
  const r = nearestRoad(c.x, c.z, 6)!
  let best = Infinity
  let u: Pt = [1, 0]
  for (let i = 0; i < r.pts.length - 1; i++) {
    const [ax, az] = r.pts[i]
    const [bx, bz] = r.pts[i + 1]
    const d = Math.hypot((ax + bx) / 2 - c.x, (az + bz) / 2 - c.z)
    const l = Math.hypot(bx - ax, bz - az)
    if (d < best && l > 0.5) (best = d), (u = [(bx - ax) / l, (bz - az) / l])
  }
  const n: Pt = [-u[1], u[0]]
  const reach = (sg: number) => {
    let s = 0
    while (curb(c.x + n[0] * s * sg, c.z + n[1] * s * sg) < 0 && s < 20) s += 0.05
    return s * sg
  }
  return { id: c.id, x: c.x, z: c.z, u, n, a: reach(-1), b: reach(1), zig: 11 }
})

/** A bus stop's shelter pose: pulled onto the pavement behind the kerb, facing the road. */
export function stopPose(s: { x: number; z: number }) {
  const west = s.x < 0
  // The west stop pole is north of the shelter. The roof faces 120 TPR.
  const z = west ? -25.9 : s.z
  const kerb = (v: number) => kerbsAt(v)[west ? 0 : 1]
  const slope = (kerb(z + 0.5) - kerb(z - 0.5))
  const nx = (west ? -1 : 1) / Math.hypot(1, slope)
  const nz = -nx * slope
  const depth = west ? 1.55 : 0.55
  return { x: kerb(z) + nx * depth, z: z + nz * depth, yaw: Math.atan2(-nx, -nz), nx, nz }
}
/**
 * No mapped Tanjong Pagar MRT exit lies inside the window, so the plaza gets a direction sign at the end of the
 * linkway instead of a canopy. `yaw` turns the sign so its front arrow points at the nearest mapped exit
 * (`TP_OSM.entrances`, exit A ~190 m east-north-east); `exit` is that exit.
 */
export const MRT_SIGN = (() => {
  const x = -13
  const z = 33
  const exit = TP_OSM.entrances
    .filter((e) => e.station === 'Tanjong Pagar')
    .reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a))
  const dx = exit.x - x
  const dz = exit.z - z
  // a board facing local +Z reads its right-hand side along local +X; turn local +X onto the exit
  return { x, z, yaw: Math.atan2(-dz, dx), exit }
})()

// --- colliders ---------------------------------------------------------------------------------

const CELL = 0.5
const X0 = rect.minX - 8
const Z0 = rect.minZ - 8
const NX = Math.ceil((rect.maxX + 8 - X0) / CELL)
const NZ = Math.ceil((rect.maxZ + 8 - Z0) / CELL)
const cellOf = (v: number, origin: number) => Math.floor((v - origin) / CELL)

/** Rasterise a polygon onto the grid (cell centres inside), optionally keeping only cells `keep` accepts. */
function raster(grid: Uint8Array, poly: readonly Pt[], keep?: (x: number, z: number) => boolean) {
  let x0 = Infinity
  let x1 = -Infinity
  let z0 = Infinity
  let z1 = -Infinity
  for (const [x, z] of poly) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z))
  const firstCol = Math.max(0, cellOf(x0, X0))
  const lastCol = Math.min(NX - 1, cellOf(x1, X0))
  const lastRow = Math.min(NZ - 1, cellOf(z1, Z0))
  for (let row = Math.max(0, cellOf(z0, Z0)); row <= lastRow; row++) {
    const z = Z0 + (row + 0.5) * CELL
    const crossings: number[] = []
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j]
      if ((zi > z) !== (zj > z)) crossings.push(((xj - xi) * (z - zi)) / (zj - zi) + xi)
    }
    crossings.sort((a, b) => a - b)
    let next = 0
    for (let col = firstCol; col <= lastCol; col++) {
      const x = X0 + (col + 0.5) * CELL
      // insidePoly counts crossings strictly to the right of the sample.
      while (next < crossings.length && crossings[next] <= x) next++
      if ((crossings.length - next) % 2 && (!keep || keep(x, z))) grid[row * NX + col] = 1
    }
  }
}

/** Merge filled cells into few boxes: runs along X, then identical runs stacked along Z. */
function boxes(grid: Uint8Array, y0: number, y1: number): AABB[] {
  const out: AABB[] = []
  const open = new Map<string, AABB>()
  for (let j = 0; j < NZ; j++) {
    const runs: [number, number][] = []
    for (let i = 0; i < NX; i++) {
      if (!grid[j * NX + i]) continue
      const s = i
      while (i < NX && grid[j * NX + i]) i++
      runs.push([s, i])
    }
    const keep = new Map<string, AABB>()
    for (const [s, e] of runs) {
      const k = `${s},${e}`
      const prev = open.get(k)
      if (prev) prev.max[2] = Z0 + (j + 1) * CELL
      const b = prev ?? { min: [X0 + s * CELL, y0, Z0 + j * CELL], max: [X0 + e * CELL, y1, Z0 + (j + 1) * CELL] }
      if (!prev) out.push(b)
      keep.set(k, b)
    }
    open.clear()
    for (const [k, b] of keep) open.set(k, b)
  }
  return out
}

// Map the walking edge into the back of the Duxton terraces. The public route
// around these blocks leaves the rectangle on Duxton Hill (OSM 739513985).
// The three inner points lie inside the houses, behind the public elevations.
const duxtonBacks: Pt[] = [[X0, Z0], [-65, Z0], [-58, -120], [-86, -106], [X0, -87]]
export const behindDuxtonTerraces = (x: number, z: number) => insidePoly(x, z, duxtonBacks)

export function buildBuildingRasters() {
  const solid = new Uint8Array(NX * NZ)
  raster(solid, duxtonBacks)
  const arcade = new Uint8Array(NX * NZ)
  const heroById = new Map(HEROES.map((f) => [f.b.id, f]))
  for (const b of TP_OSM.buildings) {
    if (b.minHeight > 2.5) continue
    const f = heroById.get(b.id)
    if (b === VOID_DECK) continue
    if (b.kind === 'pavilion') continue
    if (f) {
      raster(solid, b.poly, (x, z) => behind(f, x, z) > (f === BBQ_CORNER ? DINING_DEPTH : ARC))
      raster(arcade, b.poly, (x, z) => behind(f, x, z) <= ARC)
    } else raster(solid, b.poly, b.holes && ((x, z) => !b.holes!.some(hole => insidePoly(x, z, hole))))
  }
  return { solid, arcade }
}

const { solid, arcade } = buildBuildingRasters()
/** Arcade cells, for footstep surfaces (the five-foot way is tiled). */
export const onArcade = (x: number, z: number) => {
  const i = cellOf(x, X0)
  const j = cellOf(z, Z0)
  return i >= 0 && j >= 0 && i < NX && j < NZ && arcade[j * NX + i] === 1
}

export const tpColliders: AABB[] = [...boxes(solid, 0, 30), ...boxes(arcade, GF - 0.2, 30)]
const box = (x: number, z: number, hx: number, hz: number, y1 = 4) => tpColliders.push({ min: [x - hx, 0, z - hz], max: [x + hx, y1, z + hz] })

for (const counter of BANQUETTES) {
  const { o, ux, out } = BBQ_CORNER
  const back = DINING_DEPTH - counter.depth / 2
  const cx = o[0] + ux[0] * counter.along - out[0] * back
  const cz = o[1] + ux[1] * counter.along - out[1] * back
  const hx = (Math.abs(ux[0]) * counter.width + Math.abs(out[0]) * counter.depth) / 2
  const hz = (Math.abs(ux[1]) * counter.width + Math.abs(out[1]) * counter.depth) / 2
  box(cx, cz, hx, hz, 1.25)
}

/** Five-foot way columns on the front line, between and at the ends of each hero unit. */
export const COLUMNS: Pt[] = []
for (const f of HEROES) {
  const supports = f.b.id === MODERNIST ? [0.12, f.width/3, 2*f.width/3, f.width-0.12] : [0.25, f.width - 0.25]
  const inset = f.b.id === MODERNIST ? 0 : 0.25
  for (const t of supports) {
    const x = f.o[0] + f.ux[0] * t - f.out[0] * inset
    const z = f.o[1] + f.ux[1] * t - f.out[1] * inset
    if (f.b.id !== MODERNIST && COLUMNS.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 0.6)) continue
    COLUMNS.push([x, z])
    box(x, z, 0.28, 0.28, GF)
  }
}

// void deck: the slab's columns and its lift core block, the rest is open
export const VOID_COLUMNS: Pt[] = []
{
  const p = VOID_DECK.poly
  for (let i = 0; i < p.length; i++) {
    const [ax, az] = p[i]
    const [bx, bz] = p[(i + 1) % p.length]
    const len = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.round(len / 6.5))
    for (let k = 0; k < n; k++) {
      const t = k / n
      const ix = (bz - az) / len
      const iz = -(bx - ax) / len
      VOID_COLUMNS.push([ax + (bx - ax) * t - ix * 0.6, az + (bz - az) * t - iz * 0.6])
    }
  }
  for (const [x, z] of VOID_COLUMNS) box(x, z, 0.4, 0.4, VOID_H)
  const deck = new Uint8Array(NX * NZ)
  raster(deck, p)
  tpColliders.push(...boxes(deck, VOID_H, 30))
  const [cx, cz] = VOID_CORE
  box(cx, cz, 2.6, 2.2, VOID_H)
}

const podium = new Uint8Array(NX * NZ)
raster(podium, PLAZA_DECK)
tpColliders.push(...boxes(podium, 5.3, 6.2))
export const PODIUM_PIERS: Pt[] = [[-42,29],[-35,37],[-28,44],[-51,27],[-61,26],[-69,39]]
for (const [x,z] of PODIUM_PIERS) box(x,z,0.38,0.38,5.3)

const shelter = stopPose(STOPS[0])
function shelterBox(u: number, v: number, half: number, h: number) {
  const c = Math.cos(shelter.yaw)
  const s = Math.sin(shelter.yaw)
  box(shelter.x + u*c + v*s, shelter.z - u*s + v*c, half, half, BASE+h)
}
for (const u of [-2.9,2.9]) for (const v of [-0.94,0.94]) shelterBox(u,v,0.18,2.65)
for (let u = -2.9; u <= 3; u += 0.25) shelterBox(u,-0.94,0.15,2.55)
shelterBox(3.6,1,0.07,3.2)
for (const u of [-2.3,0,2.3]) shelterBox(u,1.5,0.09,0.7)
const eastPole = stopPose(STOPS[1])
box(eastPole.x, eastPole.z, 0.07, 0.07, 3.2)

export const PALMS: Pt[] = [-62,-56,-50,-38,-19,-13,-7,-1,5].map(z => [kerbsAt(z)[0]-0.65,z])
// KartaView 1887779193. Leave breaks beside the stops, crossing and junction.
export const KERB_BEDS = [
  ...[[-63,-48],[-41,-35],[-20,-7],[-3,6]].map(([a,b]) => ({a,b,side:0})),
  ...[[-54,-34],[-24,-16]].map(([a,b]) => ({a,b,side:1})),
].flatMap(({a,b,side}) => Array.from({length:b-a}, (_,i) => {
  const z = a+i+0.5
  const x = kerbsAt(z)[side]+(side ? 0.6 : -0.65)
  box(x,z,0.38,0.5,BASE+0.5)
  return {x,z,rail:side===0}
}))

// Parallel parking on the east kerb. Leave the bus stop and the junction clear.
export const PARKED = [-48,-41,-33].map(z => {
  const east = (v: number) => kerbsAt(v)[1]
  const yaw = Math.atan2(east(z+1)-east(z-1),2)
  const x = east(z)-1.08
  const hx = Math.abs(Math.sin(yaw))*2.05 + Math.abs(Math.cos(yaw))*0.84
  const hz = Math.abs(Math.cos(yaw))*2.05 + Math.abs(Math.sin(yaw))*0.84
  box(x,z,hx,hz,1.5)
  return { x,z,yaw }
})

// Kerbside parking visible in the Duxton and Tras panoramas. Follow the mapped
// road tangent at each bay so the cars and parking corners turn with the street.
export const TERRACE_CARS: typeof PARKED = []
for (const [name, z, side] of [
  ['Duxton Road',-96,1], ['Duxton Road',-89,1], ['Duxton Road',-78,-1], ['Duxton Road',-71,-1],
  ['Tras Street',-87,1], ['Tras Street',-80,1], ['Tras Street',-44,-1],
] as const) {
  for (const road of roadsByName.get(name) ?? []) {
    const i = road.pts.findIndex(([x,az],j) => j+1<road.pts.length &&
      (az-z)*(road.pts[j+1][1]-z)<0 && inWindow(x,z,15))
    if (i<0) continue
    const [a,b]=road.pts.slice(i,i+2)
    const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz)
    const centre=a[0]+dx*(z-a[1])/dz
    const nx=Math.abs(dz)/len, nz=-Math.sign(dz)*dx/len
    let off=0
    while(off<16 && curb(centre+side*nx*off,z+side*nz*off)<0) off+=0.1
    off-=1.1
    const x=centre+side*nx*off, cz=z+side*nz*off, yaw=Math.atan2(dx,dz)
    if (!inWindow(x,cz,-1) || curb(x,cz)>-0.65) continue
    TERRACE_CARS.push({x,z:cz,yaw})
    box(x,cz,Math.abs(Math.sin(yaw))*2.05+Math.abs(Math.cos(yaw))*.84,
      Math.abs(Math.cos(yaw))*2.05+Math.abs(Math.sin(yaw))*.84,1.5)
    break
  }
}

{
  const { x, z, yaw } = MRT_SIGN
  box(x - Math.cos(yaw) * 1.04, z + Math.sin(yaw) * 1.04, 0.12, 0.12, 3.1)
}
/** The void deck's two stone tables, either side in front of the lift lobby, with room to get round every stool. */
export const STONE_TABLES: Pt[] = [
  [VOID_CORE[0] - 5, VOID_CORE[1] - 5.4],
  [VOID_CORE[0] + 4, VOID_CORE[1] - 5.4],
]
export const BBQ_TABLES: Pt[] = []
{
  const f = BBQ_CORNER
  const at = (u: number, d: number): Pt => [f.o[0] + f.ux[0] * u - f.out[0] * d, f.o[1] + f.ux[1] * u - f.out[1] * d]
  // two rows: OSM maps the shop 5.7 m deep, so a third row (6.6 m in) stood in the back wall
  for (const [u, d] of [[0.28, 0.85], [0.72, 0.85], [0.43, 2.05], [0.87, 2.05]]) BBQ_TABLES.push(at(f.width * u, d))
}

export const PARK_TREES: Pt[] = [
  ...TP_OSM.trees.filter(t => inWindow(t.x, t.z, 7)).map((t): Pt => [t.x, t.z]),
  // Canopy visible behind the benches in frame 1887719497.
  [-32, 32], [-36, 35], [-54, 15], [-61, 17],
  [66, 100], [78, 98], [83, 107], [79, 118], [65, 122], [86, 121], [69, 136],
].filter((p): p is Pt => curb(p[0], p[1]) > 0.5 && !TP_OSM.buildings.some(b => insidePoly(p[0], p[1], b.poly)))
for (const [x, z] of PARK_TREES) box(x, z, 0.24, 0.24)

// Street View shows low planted pockets behind the Craig Road pavement on the HDB side.
export const CRAIG_VERGE = [
  { x: -40.6, z: 21.7, hx: 1.42, hz: 0.95, height: 0.75 },
  { x: -47.1, z: 20.2, hx: 1.7, hz: 0.97, height: 0.9 },
  { x: -56.4, z: 18.9, hx: 1.2, hz: 0.92, height: 0.65 },
  { x: -64.9, z: 17.7, hx: 1.6, hz: 1.0, height: 0.85 },
]
for (const { x, z, hx, hz, height } of CRAIG_VERGE) box(x, z, hx, hz, BASE + height)

export const TP_SEATS: (Seat & { parkBench?: true })[] = [
  ...BBQ_TABLES.flatMap(([x, z]) => stoolsAround(x, z, GRILL_STOOLS)),
  ...STONE_TABLES.flatMap(([x, z]) => stoolsAround(x, z, STONE_STOOLS)),
  { x: shelter.x, z: shelter.z, h: 0.48, yaw: shelter.yaw, w: 4.2 },
  // OSM bench nodes 6168476785 and 6168476985 on the west path in Tras Link Park.
  { x: 72.50, z: 107.07, h: 0.45, w: 1.8, yaw: -Math.PI/2, parkBench: true },
  { x: 72.31, z: 113.45, h: 0.45, w: 1.8, yaw: -Math.PI/2, parkBench: true },
]
export const TP_TABLES = [
  ...BBQ_TABLES.map(([x, z]) => tableBlock(x, z, 0.45, 0.94)),
  ...STONE_TABLES.map(([x, z]) => tableBlock(x, z, 0.62, 0.95)),
]

// --- ground and surfaces -----------------------------------------------------------------------

export function tpGround(x: number, z: number) {
  return curb(x, z) > 0 ? BASE : 0
}
