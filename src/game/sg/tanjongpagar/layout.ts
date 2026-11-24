import { C } from '@/lib/palette'
import { WALK_RECT, inWalk } from '@shared/net/config'
import { BASE, type AABB } from '../../layout'
import { fillSlivers, insidePoly, isCarriageway, roadField, sample } from '../field'
import type { OsmBuilding, OsmRoad, Pt } from '../osm'
import { TP_OSM } from './osm.generated'
import { KOPI_STOOLS, STONE_STOOLS, stoolsAround, tableBlock } from '../furniture'
import type { Seat } from '../../sit/seat'
import { eastShutters, MODERNIST, MODERNIST_HEIGHT, PLAZA_DECK, TWO_STOREY, westFinishes } from './overrides'
import { SG } from '../palette'

// Tanjong Pagar Road between bus stops 05421 and 05429, from the Duxton Road back lane to the
// Tanjong Pagar Plaza void deck. Every footprint, kerb and stop position comes from OpenStreetMap
// (osm.generated.ts); this file reads that data into what the game needs.

/** Enclosing radius on the coordinate axes for the legacy district API and square road field. */
const rect = WALK_RECT.tanjongpagar
export const TP_BOUNDS = Math.max(-rect.minX, rect.maxX, -rect.minZ, rect.maxZ)
/** The street field covers this half-size; beyond it the city is skyline. */
export const FIELD_HALF = TP_BOUNDS + 44

// Pavement islands up to 80 m² go back to road. That covers the two thin islands left between Tanjong Pagar Road's
// one-way ways: OSM maps no divider there and the crossing south of them has no refuge island
// (n2601329608 crossing:island=no).
export const field = fillSlivers(roadField(TP_OSM.roads, FIELD_HALF), 80)
export const curb = (x: number, z: number) => sample(field, x, z)

/** Five-foot way depth, ground-floor height and upper-floor height of a shophouse (m). */
export const ARC = 2.1
export const GF = 4.2
export const UF = 3.5

const roadsByName = new Map<string, OsmRoad[]>()
for (const r of TP_OSM.roads) if (r.name) roadsByName.set(r.name, [...(roadsByName.get(r.name) ?? []), r])

function distToRoad(x: number, z: number, r: OsmRoad) {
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

/** The road (carriageway) nearest a point, within `max` metres. */
export function nearestRoad(x: number, z: number, max = 12) {
  let best: OsmRoad | null = null
  let bd = max
  for (const r of TP_OSM.roads) {
    if (!isCarriageway(r)) continue
    const d = distToRoad(x, z, r) - r.width / 2
    if (d < bd) (bd = d), (best = r)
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
  const named = b.street ? roadsByName.get(b.street) ?? [] : []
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
    const own = named.some((r) => distToRoad(mx, mz, r) < r.width / 2 + 9) ? 2.5 : 1
    const score = b.street === 'Craig Road' && named.length
      ? -Math.min(...named.map((r) => distToRoad(mx, mz, r)))
      : len * onStreet * own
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
  const finish = westFinishes.get(b.id)
  const east = b.street === 'Tanjong Pagar Road' && out[0] < -0.5
  return {
    b,
    o: e,
    yaw: Math.atan2(-ux[1], ux[0]),
    ux,
    out,
    width,
    depth,
    hero: inWindow(mid[0], mid[1], 6) && (b.street === 'Craig Road' || curb(mid[0] + out[0] * 3, mid[1] + out[1] * 3) < 3),
    eave: b.id === MODERNIST ? MODERNIST_HEIGHT : GF + (b.levels - 1) * UF,
    wall: finish?.[0] ?? (east ? C.WALL_WHITE : WALLS[h % WALLS.length]),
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

/** The corner unit at Tanjong Pagar Road / Craig Road, opening onto Craig Road — the kopitiam. */
export const KOPITIAM = HEROES.filter((f) => {
  const [cx, cz] = f.b.poly.reduce<Pt>((s, v) => [s[0] + v[0] / f.b.poly.length, s[1] + v[1] / f.b.poly.length], [0, 0])
  return cx < JUNCTION[0] && cz < JUNCTION[1]
}).reduce((a, f) => {
  const d = (q: Frontage) => Math.min(...q.b.poly.map((v) => Math.hypot(v[0] - JUNCTION[0], v[1] - JUNCTION[1])))
  return d(f) < d(a) ? f : a
})

/** The kopitiam's blank side wall: the footprint edge across its frontage that faces the nearer road. */
export const KOPI_GABLE = (() => {
  const p = KOPITIAM.b.poly
  let best = { x: 0, z: 0, yaw: 0, w: 0, road: Infinity }
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]
    const w = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (w < 4 || Math.abs(((b[0] - a[0]) * KOPITIAM.ux[0] + (b[1] - a[1]) * KOPITIAM.ux[1]) / w) > 0.5) return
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
/** How deep the kopitiam is open to walk in before its stalls. */
// The narrow end of the irregular footprint is 5.3 m deep.
export const KOPI_OPEN = 5.15
const stallCount = Math.min(4, Math.max(2, Math.floor(KOPITIAM.width / 2.4)))
const stallBay = KOPITIAM.width / stallCount
export const KOPI_COUNTERS = Array.from({ length: stallCount }, (_, i) => ({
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
 * The zebra crossing OSM maps in the window (Craig Road at the kopitiam corner): its centre, the road
 * direction (u), and the distances along the normal (n) to either kerb.
 */
export const ZEBRA = (() => {
  const c = TP_OSM.crossings.find((k) => k.kind === 'zebra' && inWindow(k.x, k.z))!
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
  return { x: c.x, z: c.z, u, n, a: reach(-1), b: reach(1), zig: 11 }
})()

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
  for (let j = Math.max(0, cellOf(z0, Z0)); j <= Math.min(NZ - 1, cellOf(z1, Z0)); j++)
    for (let i = Math.max(0, cellOf(x0, X0)); i <= Math.min(NX - 1, cellOf(x1, X0)); i++) {
      const x = X0 + (i + 0.5) * CELL
      const z = Z0 + (j + 0.5) * CELL
      if (insidePoly(x, z, poly) && (!keep || keep(x, z))) grid[j * NX + i] = 1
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

const solid = new Uint8Array(NX * NZ)
const arcade = new Uint8Array(NX * NZ)
const heroById = new Map(HEROES.map((f) => [f.b.id, f]))
for (const b of TP_OSM.buildings) {
  if (b.minHeight > 2.5) continue
  const f = heroById.get(b.id)
  if (b === VOID_DECK) continue
  if (b.kind === 'pavilion') continue
  if (f) {
    raster(solid, b.poly, (x, z) => behind(f, x, z) > (f === KOPITIAM ? KOPI_OPEN : ARC))
    raster(arcade, b.poly, (x, z) => behind(f, x, z) <= ARC)
  } else raster(solid, b.poly)
}
/** Arcade cells, for footstep surfaces (the five-foot way is tiled). */
export const onArcade = (x: number, z: number) => {
  const i = cellOf(x, X0)
  const j = cellOf(z, Z0)
  return i >= 0 && j >= 0 && i < NX && j < NZ && arcade[j * NX + i] === 1
}

export const tpColliders: AABB[] = [...boxes(solid, 0, 30), ...boxes(arcade, GF - 0.2, 30)]
const box = (x: number, z: number, hx: number, hz: number, y1 = 4) => tpColliders.push({ min: [x - hx, 0, z - hz], max: [x + hx, y1, z + hz] })

for (const counter of KOPI_COUNTERS) {
  const { o, ux, out } = KOPITIAM
  const back = KOPI_OPEN - counter.depth / 2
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

export const PALMS: Pt[] = [-51,-37,-18,-11,-4,4].map(z => [kerbsAt(z)[0]-0.65,z])
for (const [x,z] of PALMS) box(x,z,0.42,1.1,BASE+0.43)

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

/** Northbound along the west carriageway beyond the shelter (OSM way 481596966). */
export const BUS = (() => {
  const z = -61
  const west = (at: number) => kerbsAt(at, 7)[0]
  const x = west(z) + 1.55
  return { x, z, yaw: Math.atan2(west(z - 1) - west(z + 1), -2) }
})()
box(BUS.x, BUS.z, Math.abs(Math.sin(BUS.yaw)) * 5 + Math.abs(Math.cos(BUS.yaw)) * 1.2, Math.abs(Math.cos(BUS.yaw)) * 5 + Math.abs(Math.sin(BUS.yaw)) * 1.2, 3.2)
{
  const { x, z, yaw } = MRT_SIGN
  box(x - Math.cos(yaw) * 1.04, z + Math.sin(yaw) * 1.04, 0.12, 0.12, 3.1)
}
/** The void deck's two stone tables, either side in front of the lift lobby, with room to get round every stool. */
export const STONE_TABLES: Pt[] = [
  [VOID_CORE[0] - 5, VOID_CORE[1] - 5.4],
  [VOID_CORE[0] + 4, VOID_CORE[1] - 5.4],
]
export const KOPI_TABLES: Pt[] = []
{
  const f = KOPITIAM
  const at = (u: number, d: number): Pt => [f.o[0] + f.ux[0] * u - f.out[0] * d, f.o[1] + f.ux[1] * u - f.out[1] * d]
  // two rows: OSM maps the shop 5.7 m deep, so a third row (6.6 m in) stood in the back wall
  for (const [u, d] of [[0.28, 0.85], [0.72, 0.85], [0.43, 2.05], [0.87, 2.05]]) KOPI_TABLES.push(at(f.width * u, d))
}

export const TP_SEATS: Seat[] = [
  ...KOPI_TABLES.flatMap(([x, z]) => stoolsAround(x, z, KOPI_STOOLS)),
  ...STONE_TABLES.flatMap(([x, z]) => stoolsAround(x, z, STONE_STOOLS)),
  { x: shelter.x, z: shelter.z, h: 0.48, yaw: shelter.yaw, w: 4.2 },
]
export const TP_TABLES = [
  ...KOPI_TABLES.map(([x, z]) => tableBlock(x, z, 0.45, 0.94)),
  ...STONE_TABLES.map(([x, z]) => tableBlock(x, z, 0.62, 0.95)),
]

// --- ground and surfaces -----------------------------------------------------------------------

export function tpGround(x: number, z: number) {
  return curb(x, z) > 0 ? BASE : 0
}
