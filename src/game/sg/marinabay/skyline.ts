import { MB } from './palette'
import * as T from 'three'
import { C } from '@/lib/palette'
import { Geo, cap, ribbon, walls } from '../build'
import type { Pt, OsmBuilding } from '../osm'
import { MB_OSM } from './osm.generated'
import { ACCESS_WAYS, BRIDGE_WAYS, DECK_DEPTH, DRIVE_WAYS, driveDeckSections, driveHeight, ROAD_Y, roadGradePoints, SIGNAL_CROSSINGS } from './roadGrade'
import { Sculpture, type V } from './sculpt'
import { esplanadePodium, streetWalls } from './frontage'

const towers = [116801004, 172307472, 172307471]
const deck = 116800998
const domes = [256163011, 256163012]
const center = (ring: Pt[]): Pt => ring.reduce<Pt>((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0])

const domeShell = new T.SphereGeometry(1, 16, 9, 0, Math.PI * 2, 0, Math.PI / 2)

function dome(s: Sculpture, g: Geo, glow: Geo, b: OsmBuilding) {
  const poly = b.poly,
    [cx, cz] = center(poly)
  const xs = poly.map((p) => p[0]),
    zs = poly.map((p) => p[1])
  const rx = (Math.max(...xs) - Math.min(...xs)) * 0.49,
    rz = (Math.max(...zs) - Math.min(...zs)) * 0.49
  esplanadePodium(g, glow, b, [cx, cz])
  s.add(domeShell, MB.dome, [cx, 12, cz], [rx, 24, rz])
  // Staggered triangular aluminium shades stand proud of the dark oval shell.
  for (let row = 0; row < 9; row++) {
    const phi = ((row + 0.48) * Math.PI) / 19,
      n = Math.max(6, Math.round(36 * Math.cos(phi)))
    for (let k = 0; k < n; k++) {
      const th = ((k + 0.5 * (row % 2)) * Math.PI * 2) / n
      const p = (a: number, h: number, extra = 1): V => [
        cx + rx * Math.cos(a) * Math.cos(h) * extra,
        12 + 24 * Math.sin(h) * extra,
        cz + rz * Math.sin(a) * Math.cos(h) * extra,
      ]
      const a = p(th - 2.8 / n, phi - 0.065, 1.018),
        c = p(th + 2.8 / n, phi - 0.065, 1.018)
      const tip = p(th, phi + 0.105, 1.11),
        mid = p(th, phi - 0.1, 1.06)
      g.color(MB.domeShade).tri(a, mid, tip, [Math.cos(th), 0.6, Math.sin(th)])
      g.color(MB.domeReturn).tri(mid, c, tip, [Math.cos(th), 0.6, Math.sin(th)])
    }
  }
}

function lotus(g: Geo, plain: Geo, s: Sculpture) {
  const [cx, cz] = center(MB_OSM.buildings.find((b) => b.id === 261191086)!.poly)
  s.add(new T.CylinderGeometry(11, 11.5, 5.8, 12, 1, true), MB.kioskGlass, [cx, 2.9, cz])
  s.add(new T.CylinderGeometry(14, 16, 2.6, 16), MB.podium, [cx, 6.9, cz])
  for (let k = 0; k < 6; k++) {
    const angle = k * Math.PI / 3
    const crown: V = [cx + Math.cos(angle) * 14, 6.3, cz + Math.sin(angle) * 14]
    for (const spread of [-0.24, 0.24]) {
      const foot: V = [cx + Math.cos(angle + spread) * 16, 0, cz + Math.sin(angle + spread) * 16]
      s.rod(foot, crown, 0.46, MB.podiumTop)
    }
  }
  for (let k = 0; k < 10; k++) {
    const angle = (k * Math.PI) / 5,
      high = 0.73 + 0.27 * Math.cos(angle + 1.7)
    const point = (u: number, v: number, inner = false): V => {
      const reach = 6 + u * 43 * (0.8 + 0.2 * high) - 4 * v * v * u ** 3
      const width = (4 + 10 * Math.sin(u * Math.PI * 0.84)) * v
      return [
        cx + Math.cos(angle) * reach - Math.sin(angle) * width,
        9 + high * (10 * u + 28 * u * u) + 1.9 * v * v * u - (inner ? 0 : 2 + 5 * (1 - v * v) * Math.sin(u * Math.PI)),
        cz + Math.sin(angle) * reach + Math.cos(angle) * width,
      ]
    }
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 6; j++) {
        const u = i / 7,
          t = (i + 1) / 7,
          v = j / 3 - 1,
          w = (j + 1) / 3 - 1
        for (const inner of [false, true]) {
          g.color(inner ? MB.petalInner : C.WALL_WHITE).quad(
            point(u, v, inner),
            point(t, v, inner),
            point(t, w, inner),
            point(u, w, inner),
            [Math.cos(angle), inner ? 1 : -1, Math.sin(angle)],
          )
        }
        if (j === 0 || j === 5) {
          const edge = j === 0 ? v : w,
            side = j === 0 ? -1 : 1
          g.color(stoneTrim).quad(point(u, edge), point(t, edge), point(t, edge, true), point(u, edge, true), [
            -side * Math.sin(angle),
            0,
            side * Math.cos(angle),
          ])
        }
      }
    const outward: V = [Math.cos(angle), 0, Math.sin(angle)]
    const recess = ([x, y, z]: V, lift: number): V => [
      x - outward[0] * 0.35, y + lift, z - outward[2] * 0.35,
    ]
    for (let j = 0; j < 6; j++) {
      const v = j / 3 - 1, w = (j + 1) / 3 - 1
      const a = point(1, v), b = point(1, w), c = point(1, w, true), d = point(1, v, true)
      if (k < 4 || k > 7 || j === 0 || j === 5) {
        g.color(MB.petalRim).quad(a, b, c, d, outward)
        continue
      }
      const lowA = recess(a, 0.22), lowB = recess(b, 0.22)
      const highC = recess(c, -0.22), highD = recess(d, -0.22)
      g.color(C.WALL_WHITE).quad(a, b, lowB, lowA, outward)
      g.quad(highD, highC, c, d, outward)
      if (j === 1) g.quad(a, lowA, highD, d, [-outward[2], 0, outward[0]])
      if (j === 4) g.quad(lowB, b, c, highC, [outward[2], 0, -outward[0]])
      plain.color(MB.dome).quad(lowA, lowB, highC, highD, outward)
    }
  }
}
const stoneTrim = MB.trim

function helix(s: Sculpture) {
  const ids = [395120470, 395120469, 164881537, 687965213, 687965212, 687965211]
  const pts = ids.flatMap((id, i) => MB_OSM.roads.find((r) => r.id === id)!.pts.slice(i ? 1 : 0))
  const curve = new T.CatmullRomCurve3(pts.map(([x, z]) => new T.Vector3(x, 5, z)))
  const segments = 196
  const previous: (V | undefined)[] = []
  for (let i = 0; i <= segments; i++) {
    const u = i / segments
    const p = curve.getPointAt(u), d = curve.getTangentAt(u)
    const point = (side: number, height: number): V => [p.x + d.z * side, height, p.z - d.x * side]
    const angle = u * Math.PI * 28
    for (let strand = 0; strand < 2; strand++) {
      const radius = strand ? 3.85 : 4.95
      const theta = strand ? -angle : angle
      const q = point(radius * Math.cos(theta), 7.1 + radius * Math.sin(theta))
      const last = previous[strand]
      if (last) s.rod(last, q, strand ? 0.20 : 0.27, strand ? MB.helixCool : MB.helixWarm)
      previous[strand] = q
    }
    if (i % 7 === 0) {
      for (let k = 0; k < 12; k++) {
        const ring = (n: number) => point(4.4 * Math.cos(n * Math.PI / 6), 7.1 + 4.4 * Math.sin(n * Math.PI / 6))
        s.rod(ring(k), ring(k + 1), 0.105, MB.helixCool)
      }
      s.rod(previous[0]!, previous[1]!, 0.12, stoneTrim)
    }
    if ([28, 70, 112, 154].includes(i)) {
      s.rod(point(-4, -1.8), point(4, -1.8), 0.95, MB.riser)
      for (const side of [-1, 1]) {
        const foot = point(3 * side, -1.3)
        for (const offset of [-3, 3]) {
          const top = point(3.7 * side, 4.7)
          s.rod(foot, [top[0] + offset * d.x, top[1], top[2] + offset * d.z], 0.36, MB.helixCool)
        }
      }
    }
  }
}

export function buildSkyline() {
  const plain = new Geo(),
    glass = new Geo(),
    petals = new Geo(),
    hotel = new Geo(),
    glow = new Geo(),
    roofs = new Geo(),
    s = new Sculpture()
  for (const b of MB_OSM.buildings) {
    if (b.id === 1223168029) continue
    // Museum relation 14314416's individually mapped roof plates are replaced by petals.
    if (b.id === 261191086 || (b.id >= 827855854 && b.id <= 827855930)) continue
    if (b.id >= 492119925 && b.id <= 492119974) continue // vertical slices of the observation wheel
    const [cx, cz] = center(b.poly)
    if (domes.includes(b.id)) {
      dome(s, plain, glow, b)
      continue
    }
    if (b.id >= 827847264 && b.id <= 827847308) {
      // The convention halls have successive bays of sloping pale metal roof above their glass fronts.
      const top = (p: Pt) => b.height + 0.14 * (p[0] - cx)
      walls(glass.color(MB.theatreGlass), b.poly, b.minHeight, top, { uv: (x, y) => [x / 108, y / 128] })
      for (const [i, a] of b.poly.entries()) {
        const next = b.poly[(i + 1) % b.poly.length]
        plain.color(stoneTrim).tri([cx, b.height, cz], [a[0], top(a), a[1]], [next[0], top(next), next[1]], [0, 1, 0])
        if (Math.hypot(next[0] - a[0], next[1] - a[1]) > 14)
          s.rod([a[0], top(a), a[1]], [next[0], top(next), next[1]], 0.45, stoneTrim)
      }
      continue
    }
    if (b.id === deck) {
      const inset = (scale: number) => b.poly.map<Pt>(([x, z]) => [cx + (x - cx) * scale, cz + (z - cz) * scale])
      for (const [scale, lo, hi, color] of [
        [0.94, 193, 196, MB.deckShadow],
        [0.98, 196, 199, MB.deckGold],
        [1, 199, 204, stoneTrim],
        [0.994, 204, 207, MB.deckRail],
      ] as const) {
        const ring = inset(scale)
        plain.color(color)
        walls(plain, ring, lo, () => hi)
        cap(plain, ring, lo, false)
        cap(plain, ring, hi)
      }
      glow.color(MB.deckLight)
      walls(glow, inset(1.002), 201.2, () => 202.5)
      for (let i = 0; i < 27; i++) {
        const z = 217 + i * 9.8
        const crossings = b.poly
          .flatMap(([ax, az], j) => {
            const [bx, bz] = b.poly[(j + 1) % b.poly.length]
            return az > z !== bz > z ? [ax + ((bx - ax) * (z - az)) / (bz - az)] : []
          })
          .sort((a, b) => a - b)
        if (crossings.length >= 2)
          s.oval([(crossings[0] + crossings[1]) / 2, 208, z], [3, 2.4 + (i % 3), 3.7], i % 2 ? C.LEAF_DEEP : C.LEAF_MID)
      }
      continue
    }
    if (towers.includes(b.id)) {
      const section = (u: number): Pt[] =>
        b.poly.map(([x, z]) => [cx + (x - cx) * (0.73 + 0.27 * (1 - u) ** 2) + 5 * u, cz + (z - cz) * (1 - 0.045 * u)])
      for (let floor = 0; floor < 55; floor++) {
        const u = floor / 55,
          v = (floor + 1) / 55,
          lo = b.height * u,
          hi = b.height * v,
          bottom = section(u),
          top = section(v)
        for (let j = 0; j < top.length; j++) {
          const a = bottom[j],
            b = bottom[(j + 1) % top.length],
            c = top[(j + 1) % top.length],
            d = top[j]
          const normal: V = [b[1] - a[1], 0, a[0] - b[0]]
          const at = (p: Pt, y: number): V => [p[0], y, p[1]]
          const len = Math.hypot(...normal)
          if (len >= 17)
            hotel.color(MB.hotelGlass).quad(at(a, lo), at(b, lo), at(c, hi), at(d, hi), normal, [
              [0, floor / 40],
              [len / 108, floor / 40],
              [len / 108, (floor + 1) / 40],
              [0, (floor + 1) / 40],
            ])
          // Each spandrel is a narrow projecting sunshade. The two end faces read as limestone fins.
          const short = len < 17
          const offset = (p: Pt): Pt => [p[0] + (normal[0] / len) * 0.23, p[1] + (normal[2] / len) * 0.23]
          plain
            .color(short ? stoneTrim : MB.hotelFrame)
            .quad(
              at(offset(a), lo),
              at(offset(b), lo),
              at(offset(short ? c : b), short ? hi : lo + 0.34),
              at(offset(short ? d : a), short ? hi : lo + 0.34),
              normal,
            )
          if (!short && floor % 11 === 0) {
            s.rod(at(offset(a), lo), at(offset(d), Math.min(lo + 38.6, 193)), 0.74, stoneTrim)
          }
        }
      }
      continue
    }
    glass.color(b.height > 42 ? [MB.towerBlue, MB.towerGreen, MB.towerSilver][b.id % 3] : MB.lowWall)
    streetWalls(plain, glass, glow, b)
    roofs.color(b.height < 25 ? MB.lowRoof : MB.highRoof)
    cap(roofs, b.poly, b.height, true, undefined, b.holes)
    if (b.minHeight > 1) cap(roofs, b.poly, b.minHeight, false, undefined, b.holes)
  }
  // The mapped wheel volume is sliced vertically. Trace its rim and keep the spaces between spokes open.
  const wheel = MB_OSM.buildings.find((b) => b.id === 492119951)!
  const [wx, wz] = center(wheel.poly)
  const rim = (a: number, offset = 0): V => [
    wx + Math.cos(a) * 57 + offset * 0.65,
    91 + 74 * Math.sin(a),
    wz - Math.cos(a) * 47 + offset * 0.77,
  ]
  for (let k = 0; k < 32; k++) {
    const a = (k * Math.PI) / 16,
      c = ((k + 1) * Math.PI) / 16
    for (const side of [-2, 2]) s.rod(rim(a, side), rim(c, side), 0.85, MB.wheelRim)
    s.rod([wx, 91, wz], rim(a), 0.35, MB.spoke)
    s.oval(rim(a), [3.1, 1.8, 2.0], MB.capsule)
  }
  for (const z of [-12, 12]) s.rod([wx + z, 1, wz + z], [wx, 91, wz], 2.1, MB.wheelLeg)
  const crown = new T.IcosahedronGeometry(1, 0)
  for (const tree of MB_OSM.trees) {
    const width = 3.2 + (tree.id % 7) * 0.27
    s.add(crown, tree.id % 2 ? MB.foliageA : MB.foliageB, [tree.x, 6.2, tree.z], [width, 2.6, width])
    s.rod([tree.x, 0, tree.z], [tree.x, 5, tree.z], 0.37, MB.bark)
  }
  lotus(petals, plain, s)
  helix(s)
  for (const r of MB_OSM.roads.filter((r) => r.name === 'The Helix' || r.name === 'Waterfront Promenade')) {
    glow.color(r.name === 'The Helix' ? MB.helixLight : MB.walkwayLight)
    ribbon(glow, r.pts, 0.72, 5.4, 3.1)
  }
  for (const r of MB_OSM.roads) {
    if (r.name === 'Jubilee Bridge') continue
    const bridge = BRIDGE_WAYS.has(r.id) || r.name === 'The Helix' || r.name?.endsWith(' Bridge')
    if (!bridge && ['footway', 'pedestrian'].includes(r.kind)) continue
    const h = bridge ? (r.name === 'The Helix' ? 4.85 : 4) : ACCESS_WAYS.has(r.id) ? ROAD_Y : -0.075
    const graded = DRIVE_WAYS.has(r.id)
    plain.color(bridge && !graded ? MB.bridge : C.ASPHALT)
    const pts = graded ? roadGradePoints(r.pts) : r.pts
    const width = bridge ? Math.max(6, r.width) : r.width
    ribbon(plain, pts, width, graded ? driveHeight : h)
    if (graded) {
      plain.color(MB.bridge)
      for (const { ring, heights, solid } of driveDeckSections(r.pts, width)) {
        const bottom = (i: number) => solid ? -0.1 : heights[i] - DECK_DEPTH
        const vert = (i: number, y: number): [number, number, number] => [ring[i][0], y, ring[i][1]]
        if (!solid) {
          plain.quad(vert(0, bottom(0)), vert(1, bottom(1)), vert(2, bottom(2)), vert(3, bottom(3)), [0, -1, 0])
        }
        for (const [a, b] of [[0, 1], [2, 3]]) {
          const dx = ring[b][0] - ring[a][0], dz = ring[b][1] - ring[a][1]
          plain.quad(vert(a, bottom(a)), vert(b, bottom(b)), vert(b, heights[b]), vert(a, heights[a]), [-dz, 0, dx])
        }
        if (solid) {
          const highAtEnd = heights[1] > heights[0]
          const [a, b] = highAtEnd ? [1, 2] : [3, 0]
          const dx = ring[b][0] - ring[a][0], dz = ring[b][1] - ring[a][1]
          plain.quad(vert(a, bottom(a)), vert(b, bottom(b)), vert(b, heights[b]), vert(a, heights[a]), [-dz, 0, dx])
        }
      }
    }
    if (bridge) {
      plain.color(MB.bridge)
      for (const side of [-1, 1]) {
        ribbon(plain, pts, 0.52, graded ? (z) => driveHeight(z) + 0.6 : h + 0.6, side * (Math.max(6, r.width) / 2 - 0.2))
      }
    }
    const crossingId = SIGNAL_CROSSINGS.get(r.id)
    const crossing = crossingId && MB_OSM.crossings.find((c) => c.id === crossingId)
    if (crossing) {
      const [a, b] = r.pts
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length
      plain.color(C.ROAD_PAINT)
      for (const lip of [-1.45, 1.45]) {
        const x = crossing.x + ux * lip, z = crossing.z + uz * lip
        const line: Pt[] = [[x - ux * 0.14, z - uz * 0.14], [x + ux * 0.14, z + uz * 0.14]]
        for (const across of [-6, -4, -2, 0, 2, 4, 6]) {
          ribbon(plain, line, 1.15, driveHeight(z) + 0.008, across)
        }
      }
    }
  }
  return {
    petals: petals.build(),
    hotel: hotel.build(),
    plain: plain.build(),
    glass: glass.build(),
    roofs: roofs.build(),
    glow: glow.build(),
    details: s.finish(),
  }
}

// Two matching repeating strips, one daylight curtain wall and one lit-room mask.
// Wide dark panes between pale mullions remain legible across the full-width bay.
export function facade(lit: boolean) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 800
  const g = c.getContext('2d')!
  g.fillStyle = lit ? MB.mask : MB.mullion
  g.fillRect(0, 0, c.width, c.height)
  let seed = 1417
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const windows = [MB.paneA, MB.paneB, MB.paneC, MB.paneD]
  const rooms = [MB.roomA, MB.roomB, MB.roomC, MB.roomD, MB.roomE, MB.roomF, MB.roomG, MB.roomH, MB.roomI]
  for (let j = 0; j < 40; j++) {
    for (let i = 0; i < 32; i++) {
      const tone = Math.floor(next() * windows.length)
      const room = Math.floor(next() * rooms.length)
      g.fillStyle = lit ? rooms[room] : windows[tone]
      g.fillRect(i * 24 + 2, j * 20 + 2, 20, 14)
      // A drawn curtain and the shadow below each balcony break up the glow.
      if (lit) {
        g.fillStyle = MB.curtain
        g.fillRect(i * 24 + 2, j * 20 + 2, 3 + (room % 5), 14)
      }
    }
    g.fillStyle = lit ? MB.balconyNight : MB.balconyDay
    g.fillRect(0, j * 20 + 17, c.width, 1)
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}
