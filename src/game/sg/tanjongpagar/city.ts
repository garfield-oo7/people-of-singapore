import * as THREE from 'three'
import { C } from '@/lib/palette'
import { BASE } from '../../layout'
import { cap, clipRing, dashes, Geo, ribbon, splitRing, walls } from '../build'
import { contours, islands, isCarriageway, ringArea } from '../field'
import type { OsmBuilding, Pt } from '../osm'
import { FACADE_BAY, TOWER_TILE } from '../textures'
import { TP_OSM } from './osm.generated'
import { ARC, behind, curb, lawnMargin, lawns, inStreetField, streetRect, field, GF, KERB_BEDS, DINING_DEPTH, BBQ_CORNER, nearestRoad, PARKED, TERRACE_CARS, SHOPHOUSES, STOPS, UF, VOID_DECK, VOID_H, ZEBRAS, type Frontage } from './layout'
import { MODERNIST, PLAZA_DECK, rearRoofChecks, towerFinish, towerHeights } from './overrides'
import { plantedTower } from './Oasia'
import { buildPinnacle, pinnacleParts } from './Pinnacle'
import { streetBlock, towerEntrances } from './Blocks'
import { terrace } from './Terraces'
import { craigCanopies, craigVergeBeds } from './Craig'
import { SG } from '../palette'

// Everything that is built straight from the map, as a handful of big geometries:
// footprint bodies with pitched clay-tile roofs, towers, the pavement islands and their kerbs, road paint.

export type CityGeo = {
  /** painted walls (vertex colour) */
  trellis: THREE.BufferGeometry
  distantWalls: THREE.BufferGeometry
  distantRoofs: THREE.BufferGeometry
  blocks: THREE.BufferGeometry
  arcades: { fronts: Frontage[]; centre: Pt; facade: THREE.BufferGeometry; trim: THREE.BufferGeometry }[]
  terraces: THREE.BufferGeometry
  walls: THREE.BufferGeometry
  /** clay tile roofs (uv in metres / 2) */
  roofs: THREE.BufferGeometry
  /** shophouse fronts away from the walkable street (facade atlas) */
  fronts: THREE.BufferGeometry
  /** tower and block facades (tower atlas + night mask) */
  towers: THREE.BufferGeometry
  pinnacle: THREE.BufferGeometry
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
  const rearRoof = rearRoofChecks.get(b.id)
  const rearEave = rearRoof ? rearRoof - Math.min((D-split)*0.21,3) : Math.max(GF, f.eave - UF)
  const sections = [
    { t0: 0, t1: split, eave: f.eave },
    ...(split < D ? [{ t0: split, t1: D, eave: rearEave }] : []),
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
    const hidden = (a: Pt, c: Pt) => si > 0 && rearEave<=f.eave && at(a, sec.t0) && at(c, sec.t0)
    const isFront = (a: Pt, c: Pt) => at(a, 0) && at(c, 0)
    g.walls.color(f.wall)
    if (si === 0 && f.hero) {
      walls(g.walls, ring, GF, roofY)
      // the barbecue restaurant's dining room runs back to DINING_DEPTH, open to the five-foot way and the side street
      const open = f === BBQ_CORNER ? DINING_DEPTH : ARC
      const ground = clipRing(poly, (p) => t(p) - open)
      walls(g.walls, ground, 0, () => GF, { skip: (a, c) => f === BBQ_CORNER && at(a, open) && at(c, open) })
      g.flats.color(f.trim)
      cap(g.flats, clipRing(poly, (p) => open - t(p)), GF, false)
      if (f === BBQ_CORNER) {
        // Inset the white lining at the party wall shared with No. 132.
        const neighbour = TP_OSM.buildings.find(({ id }) => id === 172814110)
        let lining = ground
        for (const [i, [ax, az]] of b.poly.entries()) {
          const [bx, bz] = b.poly[(i + 1) % b.poly.length]
          const shared = neighbour?.poly.some(([x, z], j, ring) => {
            const [nextX, nextZ] = ring[(j + 1) % ring.length]
            return x === bx && z === bz && nextX === ax && nextZ === az
          })
          if (!shared) continue
          const dx = bx - ax, dz = bz - az
          const length = Math.hypot(dx, dz)
          lining = clipRing(ground, ([x, z]) => (dx * (z - az) - dz * (x - ax)) / length - 0.02)
          break
        }
        g.walls.color(C.WALL_WHITE)
        walls(g.walls, [...lining].reverse(), 0, () => GF)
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

/** Each facade quad either samples its window mask or the black corner of the
 * atlas. This keeps lit rooms fixed to their bays at night, with one material. */
function litFaces(faces: Geo, painted: boolean) {
  const geometry = faces.build(painted)
  const uv = new Float32Array(faces.uv)
  for(let i=0;i<faces.pos.length/3;i+=6) {
    const [x,y,z] = [faces.pos[3*i],faces.pos[3*i+1],faces.pos[3*i+2]]
    const hash=Math.sin(x*19.19+y*47.13+z*12.91)*43758.55
    if(hash-Math.floor(hash)>0.43) uv.fill(0,i*2,(i+6)*2)
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(uv,2))
  return geometry
}

// The beds follow a curved kerb. Bake the concrete edging, leaves and railing
// into the existing street mesh, including the gaps where pedestrians cross.
function plantKerbs(g: Geo) {
  const prism = (x: number, z: number, w: number, d: number, bottom: number, top: number, colour: string) => {
    const ring: Pt[] = [[x-w/2,z-d/2], [x+w/2,z-d/2], [x+w/2,z+d/2], [x-w/2,z+d/2]]
    g.color(colour)
    walls(g, ring, BASE + bottom, () => BASE + top)
    cap(g, ring, BASE + top)
  }
  for (const { x, z, rail } of KERB_BEDS) {
    prism(x, z, 0.76, 1, 0, 0.18, C.CONCRETE_WARM)
    prism(x, z, 0.66, 1, 0.18, 0.32, C.LEAF_DEEP)
    for (let clump = 0; clump < 3; clump++) {
      const cx = x + 0.12 * Math.sin(z + clump), cz = z + (clump - 1) / 3
      for (let leaf = 0; leaf < 7; leaf++) {
        const angle = leaf * 2.4 + z
        const dx = Math.cos(angle), dz = Math.sin(angle)
        const radius = 0.13 + 0.09 * (leaf % 3)
        g.color(leaf % 3 ? C.LEAF_MID : C.LEAF_DEEP)
        g.tri([cx - dz*0.05, BASE+0.27, cz + dx*0.05],
          [cx + dz*0.05, BASE+0.27, cz - dx*0.05],
          [cx + dx*radius, BASE+0.49+0.10*Math.cos(angle), cz + dz*radius], [0,1,0])
      }
    }
    if (rail) {
      prism(x + 0.32, z, 0.045, 1, 0.68, 0.73, C.RAIL_GREEN)
      prism(x + 0.32, z + 0.44, 0.045, 0.045, 0.12, 0.71, C.RAIL_GREEN)
    }
  }
}

export function buildCity(): CityGeo {
  const g = { trellis: new Geo(), blocks: new Geo(), terraces: new Geo(), walls: new Geo(), roofs: new Geo(), fronts: new Geo(), towers: new Geo(), flats: new Geo() }
  const pinnacle = new Geo()
  buildPinnacle(pinnacle, g.flats)
  plantKerbs(g.flats)
  craigVergeBeds(g.flats)
  const arcadeRows = new Map<string, Frontage[]>()
  const distant = {...g, walls: new Geo(), roofs: new Geo()}
  const podium = [...PLAZA_DECK]
  g.flats.color(C.CONCRETE_WARM)
  cap(g.flats, podium, 6.2, true)
  cap(g.flats, podium, 5.3, false)
  walls(g.flats, podium, 5.3, () => 6.2)
  const byId = new Map(SHOPHOUSES.map((f) => [f.b.id, f]))
  for (const b of TP_OSM.buildings) {
    if (pinnacleParts.has(b.id)) continue
    const f = byId.get(b.id)
    const streetLevel = b.minHeight < 2 && b.poly.some(p => inStreetField(p, 4))
    if (b.id === 172815271 || (!f && streetLevel && b.kind !== 'pavilion' && b.id !== 393100847 && (b.height<30 || b.id===171979324 || b.id===171979328))) {
      streetBlock(b, towerHeights.get(b.id) ?? b.height, g.blocks, g.flats, f)
    } else if (f) {
      shophouse(f, f.hero ? g : distant)
      craigCanopies(g.flats, f)
      // First-floor pantiles over the west pavement, KartaView 1887779193.
      if (b.street === 'Tanjong Pagar Road' && f.out[0]>0.5 && b.levels===2 && f.detailedKit) {
        const p=(u:number,d:number,y:number): [number,number,number] => [f.o[0]+u*f.ux[0]+d*f.out[0],y,f.o[1]+u*f.ux[1]+d*f.out[1]]
        g.roofs.quad(p(0,-0.04,GF+0.8),p(0,1.35,GF+0.16),p(f.width,1.35,GF+0.16),p(f.width,-0.04,GF+0.8),
          [0,1,0],[[0,0],[0,0.76],[f.width/2,0.76],[f.width/2,0]])
      }
      if (f.hero && !f.detailedKit) terrace(f, g.terraces, g.flats)
      if (f.hero && f.detailedKit && b.id !== MODERNIST) {
        const axis = b.street === 'Craig Road' ? 0 : 1
        const along = f.o[axis] + f.ux[axis] * f.width / 2
        const key = b.street + '/' + Math.floor(along / 16)
        const row = arcadeRows.get(key)
        if (row) row.push(f)
        else arcadeRows.set(key, [f])
      }
    }
    else if (b.id === 393100847) plantedTower(b,g.trellis,g.flats)
    else if (b.kind === 'pavilion') pavilion(b, g)
    else {
      const height = towerHeights.get(b.id) ?? b.height
      tower({ ...b, height }, g)
      if (streetLevel) towerEntrances(b,g.blocks)
    }
  }

  // pavement islands at kerb height, kerb faces down to the road, a kerbstone strip along the edge
  const loops = contours(field)
  const pave = new Geo()
  const kerbs = new Geo()
  for (const isl of islands(loops)) cap(pave, isl.outer, BASE, true, (p) => [p[0] / 1.6, p[1] / 1.6], isl.holes)
  kerbs.color(C.CONCRETE_AGED)
  const atBorder = (p: Pt) => !inStreetField(p, 0.6)
  for (const l of loops) {
    walls(kerbs, l, -0.02, () => BASE, { skip: (a, c) => atBorder(a) && atBorder(c) })
    ribbon(kerbs, [...l, l[0]], 0.32, BASE + 0.004, -0.16)
  }

  // road paint
  const paint = new Geo()
  const WHITE = C.ROAD_PAINT
  const YELLOW = C.KERB_YELLOW
  const parkingBays = [...PARKED,...TERRACE_CARS]
  const nearStop = (p: Pt) => STOPS.some((s) => Math.hypot(s.x - p[0], s.z - p[1]) < 7)
  const nearZebra = (p: Pt) => ZEBRAS.some(z => Math.hypot(z.x - p[0], z.z - p[1]) < 8.5)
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
      const parking = parkingBays.some(car => {
        const dx=p[0]-car.x, dz=p[1]-car.z
        return Math.abs(dx*Math.cos(car.yaw)-dz*Math.sin(car.yaw))<2 && Math.abs(dx*Math.sin(car.yaw)+dz*Math.cos(car.yaw))<3.3
      })
      const ok = !parking && !atBorder(p) && !nearStop(p) && !nearZebra(p) && probe !== null && !probe.alley && probe.kind !== 'service'
      if (ok) run.push(p)
      else flush()
    }
    flush()
  }
  // Short yellow corners beside parked vehicles in KartaView 1887779193.
  paint.color(YELLOW)
  for (const car of parkingBays) {
    const at = (x: number, z: number): Pt => [car.x+x*Math.cos(car.yaw)+z*Math.sin(car.yaw),car.z-x*Math.sin(car.yaw)+z*Math.cos(car.yaw)]
    for (const end of [-1,1]) ribbon(paint,[at(0.65,end*2.8),at(-0.92,end*2.8),at(-0.92,end*2.25)],0.08,0.014)
  }
  // centre and lane lines (broken white), skipping junction boxes
  const roads = TP_OSM.roads.filter((r) => isCarriageway(r) && !r.alley && r.kind !== 'service')
  const junction = (p: Pt, self: number) => roads.some((o) => o.id !== self && o.name !== roads.find((x) => x.id === self)?.name && dist(o.pts, p) < o.width / 2 + 2.5)
  for (const r of roads) {
    const inside = r.pts.filter((p) => inStreetField(p, 4))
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
  for (let z = streetRect.minZ + 6; z < streetRect.maxZ - 6; z += 1) {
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
  for (const Z of ZEBRAS) {
    const zp = (s: number, along: number): Pt => [Z.x + Z.n[0] * s + Z.u[0] * along, Z.z + Z.n[1] * s + Z.u[1] * along]
    for (let s = Z.a + 0.4; s < Z.b - 0.3; s += 1.1) ribbon(paint, [zp(s, -1.5), zp(s, 1.5)], 0.55, 0.013)
    for (const off of [Z.a + 0.45, Z.b - 0.45])
      for (const sg of [-1, 1]) {
        const zig: Pt[] = []
        for (let k = 0; k <= 5; k++) zig.push(zp(off + (k % 2 ? 0.25 : -0.25), sg * (2.2 + k * 1.0)))
        ribbon(paint, zig, 0.12, 0.013)
      }
  }

  // roads beyond the street field: flat asphalt ribbons on the outer ground
  const far = new Geo()
  far.color(C.ASPHALT)
  for (const r of TP_OSM.roads) {
    if (!isCarriageway(r)) continue
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i]
      const c = r.pts[i + 1]
      if (inStreetField(a, 2) && inStreetField(c, 2)) continue
      ribbon(far, [a, c], r.width + 1.2, -0.03)
    }
  }

  const parks = new Geo()
  for (const lawn of lawns) {
    const {x0,z0,rows,cols} = lawn
    const d = new Float32Array(cols*rows).fill(-0.5)
    for(let j=1;j<rows-1;j++) for(let i=1;i<cols-1;i++)
      d[j*cols+i] = lawnMargin(lawn,x0+i,z0+j)
    for(const island of islands(contours({x0,z0,cols,rows,cell:1,d},0.15)))
      cap(parks,island.outer,BASE+0.02,true,p=>[p[0]/4,p[1]/4],island.holes)
  }

  return {
    parks: parks.build(false),
    distantWalls: distant.walls.build(),
    distantRoofs: distant.roofs.build(false),
    trellis: g.trellis.build(false),
    blocks: litFaces(g.blocks,false),
    arcades: [...arcadeRows.values()].map(fronts => {
      const facade = new Geo(), trim = new Geo()
      const centre: [number, number] = [0, 0]
      for (const f of fronts) {
        terrace(f, facade, trim)
        centre[0] += (f.o[0] + f.ux[0] * f.width / 2) / fronts.length
        centre[1] += (f.o[1] + f.ux[1] * f.width / 2) / fronts.length
      }
      return { fronts, centre, facade: litFaces(facade, true), trim: trim.build() }
    }),
    terraces: litFaces(g.terraces,true),
    walls: g.walls.build(),
    roofs: g.roofs.build(false),
    fronts: g.fronts.build(),
    towers: g.towers.build(),
    pinnacle: pinnacle.build(),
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
