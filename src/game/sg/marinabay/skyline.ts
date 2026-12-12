import { MB } from './palette'
import { museumCentre, museumFingers } from './museum'
import * as T from 'three'
import { C } from '@/lib/palette'
import { Geo, cap, ribbon, triangulate, walls } from '../build'
import type { Pt, OsmBuilding } from '../osm'
import { MB_OSM } from './osm.generated'
import { ACCESS_WAYS, BRIDGE_WAYS, DECK_DEPTH, DRIVE_WAYS, driveDeckSections, driveHeight, ROAD_Y, roadGradePoints, SIGNAL_CROSSINGS } from './roadGrade'
import { Sculpture, type V } from './sculpt'
import { esplanadePodium, streetWalls } from './frontage'
import { crestRoof } from './crests'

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
  const { x: cx, z: cz } = museumCentre
  const radial = (a: number, r: number, h: number): V => [cx + Math.cos(a) * r, h, cz + Math.sin(a) * r]
  s.add(new T.CylinderGeometry(6.2, 6.8, 13, 16), MB.kioskGlass, [cx, 6.5, cz])
  for (let k = 0; k < museumFingers.length; k++) {
    const axis = k * Math.PI / 5
    s.rod(radial(axis, 12.5, 0), radial(axis, 17, 15.5), 0.85, C.STEEL, 1.05)
    for (const side of [-1, 1]) {
      s.rod(radial(axis, 8.2, 0), radial(axis + side * Math.PI / 5, 10.7, 13.5), 0.34, MB.domeReturn)
    }

    const [bearing, radius, tipHeight, tipWidth] = museumFingers[k]
    const angle = (bearing - 90) * Math.PI / 180
    // Wrap the small sweep from the regular 36° structural axis to the photographed tip.
    const sweep = Math.atan2(Math.sin(angle - axis), Math.cos(angle - axis))
    const point = (u: number, v: number, inner = false): V => {
      const a = axis + sweep * u * u
      // The white skins progress outward all the way to the window, including on the shortest fingers.
      const reach = 7 + (radius - 7) * (0.55 * Math.sin(u * Math.PI / 2) + 0.45 * u)
      // At the upturned end the two skins are separated radially as well as vertically.
      const lip = inner ? (2 + (tipHeight - 30) * 0.12) * u ** 3 : 0
      const rim = reach - lip - 1.3 * v * v * u ** 3
      // Keep the ten independently closed roots clear of their neighbours at the oculus.
      const width = (T.MathUtils.lerp(reach * Math.tan(Math.PI / 10), tipWidth, u ** 4) - 0.05 * (1 - u) ** 4) * v
      const roof = 24 + (tipHeight - 25) * (1 - Math.cos(u * Math.PI / 2)) + v * v * u
      const depth = 3.6 + 8.4 * (1 - u) ** 1.5 + 1.7 * (1 - v * v) * Math.sin(u * Math.PI)
      return [
        cx + Math.cos(a) * rim - Math.sin(a) * width,
        inner ? roof : roof - depth,
        cz + Math.sin(a) * rim + Math.cos(a) * width,
      ]
    }
    for (let i = 0; i < 14; i++)
      for (let j = 0; j < 6; j++) {
        const u = i / 14,
          t = (i + 1) / 14,
          v = j / 3 - 1,
          w = (j + 1) / 3 - 1
        // Follow the parametric winding even where a steep side twists past the radial axis.
        g.color(MB.petalWhite).quad(point(u, v), point(t, v), point(t, w), point(u, w))
        g.color(MB.petalInner).quad(point(u, v, true), point(u, w, true), point(t, w, true), point(t, v, true))
        g.color(stoneTrim)
        if (j === 0) g.quad(point(u, v), point(u, v, true), point(t, v, true), point(t, v))
        if (j === 5) g.quad(point(u, w), point(t, w), point(t, w, true), point(u, w, true))
        if (i === 0) g.quad(point(u, v), point(u, w), point(u, w, true), point(u, v, true))
      }
    // Set the glass inside the window reveal by interpolating the two skins in their final bay.
    const mix = (a: V, b: V, t: number): V => [
      T.MathUtils.lerp(a[0], b[0], t), T.MathUtils.lerp(a[1], b[1], t), T.MathUtils.lerp(a[2], b[2], t),
    ]
    const pane = (v: number, height: number): V => {
      const low = mix(point(1, v), point(13 / 14, v), 0.18)
      const high = mix(point(1, v, true), point(13 / 14, v, true), 0.18)
      return mix(low, high, height)
    }
    for (let j = 0; j < 6; j++) {
      const v = j / 3 - 1, w = (j + 1) / 3 - 1
      const a = point(1, v), b = point(1, w), c = point(1, w, true), d = point(1, v, true)
      if (j === 0 || j === 5) {
        g.color(MB.petalRim).quad(a, d, c, b)
        continue
      }
      const lowA = pane(v, 0.065), lowB = pane(w, 0.065)
      const highC = pane(w, 0.935), highD = pane(v, 0.935)
      g.color(C.WALL_WHITE).quad(a, lowA, lowB, b)
      g.quad(highD, d, c, highC)
      if (j === 1) g.quad(a, d, highD, lowA)
      if (j === 4) g.quad(lowB, highC, c, b)
      plain.color(MB.dome).quad(lowA, highD, highC, lowB)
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

// Transverse ribs traced on the western retail arcade, from the theatre end towards the Expo.
// Each row gives the waterfront and inland ends. Mast positions are fractions of the next span.
const arcadeSections: { water: Pt; land: Pt; masts: [number, number][] }[] = [
  { water: [619.5, 60.5], land: [624.5, 101.5], masts: [] },
  { water: [583.5, 81], land: [598.5, 113], masts: [[0.72, 34]] },
  { water: [550.5, 113], land: [586.5, 134], masts: [[0.2, 34], [0.67, 34]] },
  { water: [534, 152.5], land: [569, 162.5], masts: [[0.13, 34], [0.27, 40]] },
  { water: [518.5, 198.5], land: [554, 210], masts: [[0, 43], [0.16, 34], [0.46, 34], [0.77, 34]] },
  { water: [500, 248], land: [535.5, 262.5], masts: [[0.09, 35], [0.44, 35], [0.8, 35]] },
  { water: [477, 287], land: [515, 307.5], masts: [[0.07, 46], [0.92, 45]] },
  { water: [442, 347], land: [477.5, 367.5], masts: [[0.14, 35], [0.4, 35], [0.68, 35], [0.95, 35]] },
  { water: [409, 400], land: [440, 420], masts: [[0.21, 35], [0.47, 35], [0.73, 35]] },
  { water: [367, 449], land: [397.5, 471], masts: [] },
  { water: [310, 507.5], land: [333, 529.5], masts: [] },
]

function waterfrontArcade(g: Geo, s: Sculpture) {
  for (let i = 0; i < arcadeSections.length - 1; i++) {
    const a = arcadeSections[i], b = arcadeSections[i + 1]
    const length = Math.hypot(b.water[0] - a.water[0], b.water[1] - a.water[1])
    const point = (t: number, depth: number, y: number): V => {
      const x = a.water[0] + t * (b.water[0] - a.water[0]), z = a.water[1] + t * (b.water[1] - a.water[1])
      return [x + depth * (a.land[0] + t * (b.land[0] - a.land[0]) - x), y, z + depth * (a.land[1] + t * (b.land[1] - a.land[1]) - z)]
    }
    const profile = [[0, 18], [0.12, 21.5], [0.45, 24], [0.68, 24.5], [1, 22]]
    const bays = Math.ceil(length / 9)
    for (let k = 1; k < profile.length; k++) {
      const [d, y] = profile[k - 1], [e, h] = profile[k]
      g.color(k < 4 ? MB.domeReturn : MB.podium).quad(point(0, d, y), point(1, d, y), point(1, e, h), point(0, e, h), [0, 1, 0])
      const ribs = i === arcadeSections.length - 2 ? bays + 1 : bays
      for (let j = 0; j < ribs; j++) s.rod(point(j / bays, d, y), point(j / bays, e, h), 0.32, MB.podiumTop)
    }
    // Follow the traced eave down to the promenade where it projects beyond the mapped podium.
    const out: V = [a.water[1] - b.water[1], 0, b.water[0] - a.water[0]]
    g.color(MB.paneB).quad(point(0, 0, 0), point(1, 0, 0), point(1, 0, 18), point(0, 0, 18), out)
    for (const y of [5.5, 11, 16]) s.rod(point(0, 0, y), point(1, 0, y), 0.22, MB.mullion)
    const panels = Math.ceil(length / 5.5)
    for (let j = 0; j < panels; j++) s.rod(point(j / panels, 0, 0), point(j / panels, 0, 18), 0.15, MB.mullion)
    if (i === 0 || i === arcadeSections.length - 2) {
      const t = i === 0 ? 0 : 1
      const facing: V = [t ? out[2] : -out[2], 0, t ? -out[0] : out[0]]
      for (let k = 1; k < profile.length; k++) {
        const [d, y] = profile[k - 1], [e, h] = profile[k]
        g.color(MB.paneB).quad(point(t, d, 0), point(t, e, 0), point(t, e, h), point(t, d, y), facing)
      }
    }
    s.rod(point(0, 0, 18), point(1, 0, 18), 0.5, MB.podium)
    for (const [t, height] of a.masts) {
      const head = point(t, 0.68, height)
      s.rod(point(t, 0.68, 24.5), head, 0.48, MB.podiumTop, 0.23)
      for (const along of [-7, 7]) {
        const station = Math.min(1, Math.max(0, t + along / length))
        s.rod(head, point(station, 0.12, 21.5), 0.19, MB.podiumTop)
      }
      s.rod(head, point(t, 1, 22), 0.19, MB.podiumTop)
    }
  }
}

// Match the curved plan at each change of direction, then loft the aluminium shell across it.
function skyParkHull(g: Geo, poly: Pt[]) {
  let previous: V[] = []
  for (const z of [...new Set(poly.map(p => p[1]))].sort((a, b) => a - b)) {
    const xs: number[] = []
    for (const [i, [ax, az]] of poly.entries()) {
      const [bx, bz] = poly[(i + 1) % poly.length]
      if (az === z) xs.push(ax)
      if ((az < z && z < bz) || (bz < z && z < az)) xs.push(ax + (bx - ax) * (z - az) / (bz - az))
    }
    const left = Math.min(...xs), right = Math.max(...xs)
    const bow = Math.max(0, (230 - z) / 49)
    const section = [[0, 201], [0.05, 198], [0.18, 195], [0.35, 193], [0.65, 193], [0.82, 195], [0.95, 198], [1, 201]]
      .map<V>(([fraction, y]) => [left + fraction * (right - left), y + (201 - y) * bow * bow, z])
    for (let j = 1; previous.length && j < section.length; j++) {
      g.color(MB.highRoof).quad(previous[j - 1], previous[j], section[j], section[j - 1], [0, -1, 0])
    }
    previous = section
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
    if (b.id === 116801003) {
      // Replace the mapped retail frontage between the southwest and north corners with the traced eave.
      const waterEdge = arcadeSections.map(section => section.water).reverse()
      const ring = [...b.poly.slice(0, 25), ...waterEdge, ...b.poly.slice(49)]
      walls(glass.color(MB.lowWall), ring, b.minHeight, () => b.height, {
        uv: (u, y) => [u / 108, y / 128],
        skip: (a, next) => waterEdge.includes(a) && waterEdge.includes(next),
      })
      cap(roofs.color(MB.lowRoof), ring, b.height, true, undefined, b.holes)
      continue
    }
    const crest = crestRoof(b, MB_OSM.buildings)
    if (crest) {
      // Glass up to the eave, then a dark step face to the curved pale roof plate.
      const glassTop = crest.eave - 1
      walls(glass.color(MB.theatreGlass), b.poly, b.minHeight, () => glassTop, { uv: (x, y) => [x / 108, y / 128] })
      walls(plain.color(MB.crestStep), crest.ring, glassTop, crest.y)
      plain.color(MB.lowRoof)
      for (const piece of crest.pieces)
        for (const [a, c, d] of triangulate(piece)) plain.tri([a[0], crest.y(a), a[1]], [c[0], crest.y(c), c[1]], [d[0], crest.y(d), d[1]], [0, 1, 0])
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
      skyParkHull(plain, b.poly)
      walls(plain.color(stoneTrim), b.poly, 201, () => 204)
      cap(plain, b.poly, 204)
      const rail = inset(0.994)
      walls(plain.color(MB.deckRail), rail, 204, () => 207)
      cap(plain, rail, 207)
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
      cap(plain.color(MB.highRoof), section(1), b.height)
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
  waterfrontArcade(plain, s)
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
