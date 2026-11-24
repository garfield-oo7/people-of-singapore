import * as THREE from 'three'
import { C } from '@/lib/palette'
import { BASE } from '../../layout'
import { cap, clipRing, dashes, Geo, ribbon, splitRing, walls } from '../build'
import { contours, islands, isCarriageway, ringArea } from '../field'
import type { OsmBuilding, Pt } from '../osm'
import { FACADE_BAY, TOWER_TILE } from '../textures'
import { TP_OSM } from './osm.generated'
import { ARC, behind, curb, FIELD_HALF, field, GF, KOPI_OPEN, KOPITIAM, nearestRoad, PARKED, SHOPHOUSES, STOPS, UF, VOID_DECK, VOID_H, ZEBRA, type Frontage } from './layout'
import { MODERNIST, PLAZA_DECK, towerFinish, towerHeights, upperBridges } from './overrides'
import { SG } from '../palette'

// Everything that is built straight from the map, as a handful of big geometries:
// footprint bodies with pitched clay-tile roofs, towers, the pavement islands and their kerbs, road paint.

export type CityGeo = {
  /** painted walls (vertex colour) */
  walls: THREE.BufferGeometry
  /** clay tile roofs (uv in metres / 2) */
  roofs: THREE.BufferGeometry
  /** shophouse fronts away from the walkable street (facade atlas) */
  fronts: THREE.BufferGeometry
  /** tower and block facades (tower atlas + night mask) */
  towers: THREE.BufferGeometry
  /** flat roofs and soffits */
  flats: THREE.BufferGeometry
  pavement: THREE.BufferGeometry
  kerbs: THREE.BufferGeometry
  paint: THREE.BufferGeometry
  /** carriageways beyond the street field */
  farRoads: THREE.BufferGeometry
  /** park lawns on the pavement */
  parks: THREE.BufferGeometry
  /** kerb lines, for placing lamps and drains */
  kerbLoops: Pt[][]
}

const TOWER_WALLS = [C.WALL_WHITE, C.CONCRETE_WARM, C.WALL_BUTTER, SG.TOWER_WALL_PALE, C.WALL_POWDER]

function shophouse(f: Frontage, g: { walls: Geo; roofs: Geo; fronts: Geo; flats: Geo }) {
  const { b, depth: D } = f
  const t = (p: Pt) => behind(f, p[0], p[1])
  const along = (p: Pt) => (p[0] - f.o[0]) * f.ux[0] + (p[1] - f.o[1]) * f.ux[1]
  // a deep unit is a main block on the street and a lower rear wing behind an air well
  const split = b.id !== MODERNIST && D > 13 && b.levels > 1 ? Math.min(Math.max(D * 0.55, 8), 12) : D
  const sections = [
    { t0: 0, t1: split, eave: f.eave },
    ...(split < D ? [{ t0: split, t1: D, eave: Math.max(GF, f.eave - UF) }] : []),
  ]
  const at = (p: Pt, v: number) => Math.abs(t(p) - v) < 0.08
  for (const [si, sec] of sections.entries()) {
    const poly = clipRing(clipRing(b.poly, (p) => t(p) - sec.t0 + 0.001), (p) => sec.t1 + 0.001 - t(p))
    if (poly.length < 3) continue
    const half = (sec.t1 - sec.t0) / 2
    const mid = sec.t0 + half
    const rise = b.id === MODERNIST ? 0 : Math.min(half * 0.42, 3.0)
    const roofY = (p: Pt) => sec.eave + rise * (1 - Math.abs(t(p) - mid) / half)
    const ring = splitRing(poly, (p) => t(p) - mid)
    // the rear wing's wall against the main block is inside the building
    const hidden = (a: Pt, c: Pt) => si > 0 && at(a, sec.t0) && at(c, sec.t0)
    const isFront = (a: Pt, c: Pt) => at(a, 0) && at(c, 0)
    g.walls.color(f.wall)
    if (si === 0 && f.hero) {
      walls(g.walls, ring, GF, roofY)
      // the kopitiam's dining room runs back to KOPI_OPEN, open to the five-foot way and the side street
      const open = f === KOPITIAM ? KOPI_OPEN : ARC
      const ground = clipRing(poly, (p) => t(p) - open)
      walls(g.walls, ground, 0, () => GF, { skip: (a, c) => f === KOPITIAM && at(a, open) && at(c, open) })
      g.flats.color(f.trim)
      cap(g.flats, clipRing(poly, (p) => open - t(p)), GF, false)
      if (f === KOPITIAM) {
        // its inside: walls facing in, and a ceiling
        g.walls.color(C.WALL_WHITE)
        walls(g.walls, [...ground].reverse(), 0, () => GF)
        cap(g.flats, ground, GF - 0.01, false)
      }
    } else {
      walls(g.walls, ring, 0, roofY, { skip: (a, c) => hidden(a, c) || (si === 0 && isFront(a, c)) })
      if (si === 0) {
        // the street face from the facade atlas, one storey at a time
        g.fronts.color(f.wall)
        const fr = ring.filter((p) => at(p, 0))
        if (fr.length >= 2) {
          const [a, c] = fr
          const len = Math.hypot(c[0] - a[0], c[1] - a[1])
          const u = len / FACADE_BAY
          const out: [number, number, number] = [f.out[0], 0, f.out[1]]
          const band = (y0: number, y1: number, v0: number, v1: number) =>
            g.fronts.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], out, [[0, v0], [u, v0], [u, v1], [0, v1]])
          band(0, GF, 0, 1 / 3)
          for (let k = 1; k < b.levels; k++) band(GF + (k - 1) * UF, GF + k * UF, 1 / 3, 2 / 3)
        }
      }
    }
    if (b.id === MODERNIST) {
      g.flats.color(C.CONCRETE_AGED)
      cap(g.flats, poly, sec.eave, true)
      continue
    }
    if (f.hero && si === 0) {
      // White party-wall copings project above the clay tiles on the west terraces.
      g.flats.color(C.WALL_WHITE)
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i+1) % ring.length]
        if (Math.abs(t(c)-t(a)) < 1 || Math.abs(along(c)-along(a)) > 1) continue
        const nx = f.ux[0] * 0.065, nz = f.ux[1] * 0.065
        const yA = roofY(a) + 0.15, yC = roofY(c) + 0.15
        g.flats.quad([a[0]-nx,yA,a[1]-nz], [a[0]+nx,yA,a[1]+nz],
          [c[0]+nx,yC,c[1]+nz], [c[0]-nx,yC,c[1]-nz], [0,1,0])
      }
    }
    // roof: overhangs the street 0.5 m and each section's back 0.25 m, split at the ridge
    const rp = poly.map<Pt>((p) => {
      const d = t(p)
      const push = d < sec.t0 + 0.3 ? (si === 0 ? 0.5 : 0) : d > sec.t1 - 0.3 ? -0.25 : 0
      return [p[0] + f.out[0] * push, p[1] + f.out[1] * push]
    })
    const slope = Math.hypot(rise, half) / half
    for (const part of [clipRing(rp, (p) => mid - t(p)), clipRing(rp, (p) => t(p) - mid)]) {
      if (part.length < 3) continue
      const tris = THREE.ShapeUtils.triangulateShape(part.map(([x, z]) => new THREE.Vector2(x, z)), [])
      const P = (p: Pt): [number, number, number] => [p[0], roofY(p), p[1]]
      const U = (p: Pt): [number, number] => [along(p) / 2, (Math.abs(t(p) - mid) * slope) / 2]
      for (const [i, j, k] of tris) g.roofs.tri(P(part[i]), P(part[j]), P(part[k]), [0, 1, 0], U(part[i]), U(part[j]), U(part[k]))
    }
  }
}

/** The red trellis and the open garden floors facing Tanjong Pagar Road, from
 * Bjoertvedt's November 2018 Commons photograph. All rings follow the OSM footprint. */
function plantedTower(b: OsmBuilding, g: { flats: Geo }) {
  const cx = b.poly.reduce((v, p) => v + p[0], 0) / b.poly.length
  const cz = b.poly.reduce((v, p) => v + p[1], 0) / b.poly.length
  const ringAt = (scale: number): Pt[] => b.poly.map(([x, z]) => [cx + (x - cx) * scale, cz + (z - cz) * scale])
  const core = ringAt(0.68)
  g.flats.color(C.GLASS)
  walls(g.flats, core, 0, () => 162)
  cap(g.flats, core, 162, true)
  for (const deck of [47, 88, 128, 161]) {
    g.flats.color(C.LEAF_DEEP)
    cap(g.flats, b.poly, deck, true)
    g.flats.color(C.CONCRETE_AGED)
    cap(g.flats, b.poly, deck - 0.8, false)
  }
  for (let i = 0; i < b.poly.length; i++) {
    const a = b.poly[i], q = b.poly[(i + 1) % b.poly.length]
    const dx = q[0] - a[0], dz = q[1] - a[1]
    const broad = Math.hypot(dx, dz) > 14
    const point = (u: number, y: number): [number, number, number] => {
      const taper = 1 - Math.max(0, (y - 163) / 30) ** 1.7 * 0.38
      return [cx + (a[0] + u * dx - cx) * taper, y, cz + (a[1] + u * dz - cz) * taper]
    }
    const panel = (lo: number, hi: number, y: number, top: number) =>
      g.flats.quad(point(lo, y), point(hi, y), point(hi, top), point(lo, top), [dz, 0, -dx])
    const bays = broad ? 10 : 3
    for (let y = 0; y < b.height; y += 4) {
      const top = Math.min(y + 4, b.height)
      const opening = broad && [47, 88, 128, 161].some(floor => y >= floor && y < floor + 17)
      if (opening) continue
      for (let j = 0; j < bays; j++) {
        const green = !broad && Math.sin(y / 23 + i) + Math.cos(i * 2 + j) > -0.3
        g.flats.color(green ? C.LEAF_DEEP : SG.OASIA_SCREEN)
        panel(j / bays, (j + (broad ? 0.2 : 0.86)) / bays, y, top)
      }
      g.flats.color(C.TERRACOTTA)
      panel(0, 1, y, y + 0.45)
    }
  }
}

function tower(b: OsmBuilding, g: { towers: Geo; flats: Geo }) {
  const h = (b.id * 2654435761) >>> 0
  const y0 = b.id === VOID_DECK.id ? VOID_H : b.minHeight
  g.towers.color(towerFinish.get(b.id) ?? (b.height > 140 && b.levels > 55 ? SG.SUPERTALL_GLASS : TOWER_WALLS[h % TOWER_WALLS.length]))
  const [tw, defaultHeight] = TOWER_TILE
  const hdb = b.id === 171979324 || b.id === 171979328
  // The atlas contains six rows. There are 26 residential levels over the open lobby.
  const th = hdb ? 6 * (b.height - VOID_H) / 26 : defaultHeight
  for (const ring of [b.poly, ...(b.holes ?? [])]) walls(g.towers, ring, y0, () => b.height, { uv: (along, y) => [along / tw, (y - (hdb ? VOID_H : 0)) / th] })
  g.flats.color(C.CONCRETE_AGED)
  cap(g.flats, b.poly, b.height, true, undefined, b.holes)
  if (y0 > 0.5) {
    g.flats.color(C.WALL_WHITE)
    cap(g.flats, b.poly, y0, false, undefined, b.holes)
  }
}

function pavilion(b: OsmBuilding, g: { flats: Geo; walls: Geo }) {
  g.flats.color(C.TERRACOTTA)
  if (b.id === 1092494417) {
    // Tiled hipped roof visible behind the garden in KartaView 1880927993.
    const ridge: Pt[] = b.poly.map(([x,z]) => {
      const along = ((x+25) - (z-32)) * 0.32
      return [-25+along,32-along]
    })
    b.poly.forEach((p, i) => {
      const j = (i+1) % b.poly.length
      const q = b.poly[j]
      g.flats.quad([p[0],b.height,p[1]], [q[0],b.height,q[1]],
        [ridge[j][0],b.height+2,ridge[j][1]], [ridge[i][0],b.height+2,ridge[i][1]], [0,1,0])
    })
  } else cap(g.flats, b.poly, b.height, true)
  g.walls.color(C.WALL_WHITE)
  walls(g.walls, b.poly, b.height - 0.4, () => b.height)
  cap(g.flats, b.poly, b.height - 0.4, false)
}

export function buildCity(): CityGeo {
  const g = { walls: new Geo(), roofs: new Geo(), fronts: new Geo(), towers: new Geo(), flats: new Geo() }
  const podium = [...PLAZA_DECK]
  g.flats.color(C.CONCRETE_WARM)
  cap(g.flats, podium, 6.2, true)
  cap(g.flats, podium, 5.3, false)
  walls(g.flats, podium, 5.3, () => 6.2)
  const byId = new Map(SHOPHOUSES.map((f) => [f.b.id, f]))
  for (const b of TP_OSM.buildings) {
    const f = byId.get(b.id)
    if (f) shophouse(f, g)
    else if (b.id === 393100847) plantedTower(b, g)
    else if (b.kind === 'pavilion') pavilion(b, g)
    else {
      const height = towerHeights.get(b.id) ?? b.height
      tower({ ...b, height }, g)
      if (upperBridges.has(b.id)) tower({ ...b, height: 81, minHeight: 77 }, g)
      if (b.id === 171979324 || b.id === 171979328) {
        // HDB Property Information lists 27 floors in each point block.
        const centre = b.poly.reduce((c, p) => ({ x: c.x+p[0]/b.poly.length, z: c.z+p[1]/b.poly.length }), { x: 0, z: 0 })
        const balcony = b.poly.map<Pt>(([x,z]) => [x + (x-centre.x)*0.007, z + (z-centre.z)*0.007])
        const post = (x: number, z: number, top: number) => {
          const ring: Pt[] = [[x-0.18,z-0.18],[x+0.18,z-0.18],[x+0.18,z+0.18],[x-0.18,z+0.18]]
          walls(g.flats,ring,height-2.8,()=>top)
        }
        g.flats.color(C.CONCRETE_WARM)
        const frame = b.poly.map<Pt>(([x,z]) => [centre.x+(x-centre.x)*0.55,centre.z+(z-centre.z)*0.5])
        for (const [x,z] of frame) post(x,z,height+1)
        walls(g.flats,frame,height+0.65,()=>height+1)
        cap(g.flats,frame,height+1,true)
        for (let level = 1; level < 26; level++) {
          const y = VOID_H + level * (height - VOID_H) / 26
          g.flats.color(C.RAIL_GREEN)
          walls(g.flats, balcony, y, () => y + 0.48)
        }
      }
    }
  }

  // pavement islands at kerb height, kerb faces down to the road, a kerbstone strip along the edge
  const loops = contours(field)
  const pave = new Geo()
  const kerbs = new Geo()
  for (const isl of islands(loops)) cap(pave, isl.outer, BASE, true, (p) => [p[0] / 1.6, p[1] / 1.6], isl.holes)
  kerbs.color(C.CONCRETE_AGED)
  const edge = FIELD_HALF - 0.6
  const atBorder = (p: Pt) => Math.abs(p[0]) > edge || Math.abs(p[1]) > edge
  for (const l of loops) {
    walls(kerbs, l, -0.02, () => BASE, { skip: (a, c) => atBorder(a) && atBorder(c) })
    ribbon(kerbs, [...l, l[0]], 0.32, BASE + 0.004, -0.16)
  }

  // road paint
  const paint = new Geo()
  const WHITE = C.ROAD_PAINT
  const YELLOW = C.KERB_YELLOW
  const nearStop = (p: Pt) => STOPS.some((s) => Math.hypot(s.x - p[0], s.z - p[1]) < 7)
  const nearZebra = (p: Pt) => Math.hypot(ZEBRA.x - p[0], ZEBRA.z - p[1]) < 8.5
  // double yellow lines along every kerb of a real carriageway (not the back lanes)
  for (const l of loops) {
    if (Math.abs(ringArea(l)) < 4) continue
    let run: Pt[] = []
    const flush = () => {
      if (run.length > 1) {
        paint.color(YELLOW)
        ribbon(paint, run, 0.1, 0.012, 0.32)
        ribbon(paint, run, 0.1, 0.012, 0.52)
      }
      run = []
    }
    const ring = [...l, l[0]]
    for (const p of ring) {
      const probe = nearestRoad(p[0], p[1], 3)
      const parking = PARKED.some(car => p[0] > car.x && Math.abs(p[0]-car.x) < 2.5 && Math.abs(p[1]-car.z) < 3.3)
      const ok = !parking && !atBorder(p) && !nearStop(p) && !nearZebra(p) && probe !== null && !probe.alley && probe.kind !== 'service'
      if (ok) run.push(p)
      else flush()
    }
    flush()
  }
  // Short yellow corners beside parked vehicles in KartaView 1887779193.
  paint.color(YELLOW)
  for (const car of PARKED) {
    const at = (x: number, z: number): Pt => [car.x+x*Math.cos(car.yaw)+z*Math.sin(car.yaw),car.z-x*Math.sin(car.yaw)+z*Math.cos(car.yaw)]
    for (const end of [-1,1]) ribbon(paint,[at(0.65,end*2.8),at(-0.92,end*2.8),at(-0.92,end*2.25)],0.08,0.014)
  }
  // centre and lane lines (broken white), skipping junction boxes
  const roads = TP_OSM.roads.filter((r) => isCarriageway(r) && !r.alley && r.kind !== 'service')
  const junction = (p: Pt, self: number) => roads.some((o) => o.id !== self && o.name !== roads.find((x) => x.id === self)?.name && dist(o.pts, p) < o.width / 2 + 2.5)
  for (const r of roads) {
    const inside = r.pts.filter((p) => Math.abs(p[0]) < FIELD_HALF - 4 && Math.abs(p[1]) < FIELD_HALF - 4)
    if (inside.length < 2) continue
    const lines: number[] = r.oneway ? Array.from({ length: Math.max(0, r.lanes - 1) }, (_, i) => -r.width / 2 + ((i + 1) * r.width) / r.lanes) : [0]
    for (const off of lines)
      for (const d of dashes(r.pts, 3, 4.5)) {
        if (d.some((p) => junction(p, r.id) || curb(p[0], p[1]) > -0.8)) continue
        paint.color(WHITE)
        ribbon(paint, d, 0.14, 0.012, off)
      }
  }
  // Tanjong Pagar Road's two one-way carriageways: a broken white line down the middle
  const tpr = TP_OSM.roads.filter((r) => r.name === 'Tanjong Pagar Road' && r.oneway && r.lanes === 1)
  const mids: Pt[] = []
  for (let z = -FIELD_HALF + 6; z < FIELD_HALF - 6; z += 1) {
    const xs = tpr.map((r) => crossX(r.pts, z)).filter((x): x is number => x !== null)
    if (xs.length === 2 && Math.abs(xs[0] - xs[1]) < 9) mids.push([(xs[0] + xs[1]) / 2, z])
    else if (mids.length) break
  }
  for (const d of dashes(mids, 3, 4.5)) {
    if (d.some((p) => nearZebra(p))) continue
    paint.color(WHITE)
    ribbon(paint, d, 0.14, 0.012)
  }
  // the zebra and its zig-zags
  paint.color(WHITE)
  const Z = ZEBRA
  const zp = (s: number, along: number): Pt => [Z.x + Z.n[0] * s + Z.u[0] * along, Z.z + Z.n[1] * s + Z.u[1] * along]
  for (let s = Z.a + 0.4; s < Z.b - 0.3; s += 1.1) ribbon(paint, [zp(s, -1.5), zp(s, 1.5)], 0.55, 0.013)
  for (const off of [Z.a + 0.45, Z.b - 0.45])
    for (const sg of [-1, 1]) {
      const zig: Pt[] = []
      for (let k = 0; k <= 5; k++) zig.push(zp(off + (k % 2 ? 0.25 : -0.25), sg * (2.2 + k * 1.0)))
      ribbon(paint, zig, 0.12, 0.013)
    }

  // roads beyond the street field: flat asphalt ribbons on the outer ground
  const far = new Geo()
  far.color(C.ASPHALT)
  for (const r of TP_OSM.roads) {
    if (!isCarriageway(r)) continue
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i]
      const c = r.pts[i + 1]
      if (Math.max(Math.abs(a[0]), Math.abs(a[1])) < FIELD_HALF - 2 && Math.max(Math.abs(c[0]), Math.abs(c[1])) < FIELD_HALF - 2) continue
      ribbon(far, [a, c], r.width + 1.2, -0.03)
    }
  }

  const parks = new Geo()
  for (const a of TP_OSM.areas) {
    if (a.poly.some(([x, z]) => Math.abs(x) > FIELD_HALF - 2 || Math.abs(z) > FIELD_HALF - 2)) continue
    cap(parks, a.poly, BASE + 0.02, true, (p) => [p[0] / 4, p[1] / 4])
  }

  return {
    parks: parks.build(false),
    walls: g.walls.build(),
    roofs: g.roofs.build(false),
    fronts: g.fronts.build(),
    towers: g.towers.build(),
    flats: g.flats.build(),
    pavement: pave.build(false),
    kerbs: kerbs.build(),
    paint: paint.build(),
    farRoads: far.build(),
    kerbLoops: loops,
  }
}

function dist(pts: readonly Pt[], p: Pt) {
  let best = Infinity
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]
    const [bx, bz] = pts[i + 1]
    const dx = bx - ax
    const dz = bz - az
    const l2 = dx * dx + dz * dz
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2)) : 0
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - az - t * dz))
  }
  return best
}

/** Where a polyline crosses the line z = const (first crossing), or null. */
function crossX(pts: readonly Pt[], z: number) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i]
    const [bx, bz] = pts[i + 1]
    if ((az - z) * (bz - z) <= 0 && az !== bz) return ax + ((bx - ax) * (z - az)) / (bz - az)
  }
  return null
}
