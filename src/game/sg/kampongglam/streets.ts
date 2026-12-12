import type { V3 } from '../../world/kit'
import { cap, dashes, Geo, pathEdges, ribbon } from '../build'
import type { Pt } from '../osm'
import { frontage, paths, shops, terraces } from './layout'
import { paint as p } from './palette'

function strip(g: Geo, pts: Pt[], width: number, y: number, offset = 0) {
  const edge = (distance: number) => pathEdges(pts, distance).map(([point]) => point)
  cap(g, [...edge(offset - width / 2), ...edge(offset + width / 2).reverse()], y)
}

// Shared road vertices are junctions. Stop a metre back from the crossing road
// so the angled edges of Baghdad Street also stay clear of the paint.
function* markingRuns(road: (typeof paths)[number]) {
  let run: Pt[] = []
  for (const [i, point] of road.pts.entries()) {
    const [x, z] = point
    const cross = paths.find((p) => p !== road && !p.foot && p.pts.some(([a, b]) => a === x && b === z))
    if (!cross) {
      run.push(point)
      continue
    }
    const inset = ([a, b]: Pt): Pt => {
      const t = (cross.width / 2 + 1) / Math.hypot(a - x, b - z)
      return [x + t * (a - x), z + t * (b - z)]
    }
    if (i > 0) yield [...run, inset(road.pts[i - 1])]
    run = i + 1 < road.pts.length ? [inset(road.pts[i + 1])] : []
  }
  if (run.length > 1) yield run
}

export function buildPaving() {
  const g = new Geo()
  const up: V3 = [0, 1, 0]
  g.color(p.paving).quad([-400, 0, -400], [400, 0, -400], [400, 0, 400], [-400, 0, 400], up)
  for (const [i, road] of paths.entries()) {
    const { pts, width, foot } = road
    strip(g.color(foot ? p.rose : p.asphalt), pts, width, foot ? 0.002 : 0.007)
    for (const run of foot ? [pts] : markingRuns(road)) {
      for (const s of [-1, 1]) {
        strip(g.color(foot ? p.clay : p.limewash), run, foot ? 0.32 : 0.09, foot ? 0.005 : 0.011, s * (width / 2 - 0.3))
      }
      if (!foot) for (const dash of dashes(run, 2.4, 3)) ribbon(g.color(p.limewash), dash, 0.1, 0.013)
    }
    if (i === 0) {
      for (let z = 1; z < 96; z += 2) {
        ribbon(
          g.color(p.clay),
          [
            [-5.65, z],
            [5.65, z],
          ],
          0.065,
          0.006,
        )
        for (const x of [-3.8, 0, 3.8]) {
          g.color(p.clay).quad([x, 0.006, z - 0.52], [x - 0.52, 0.006, z], [x, 0.006, z + 0.52], [x + 0.52, 0.006, z], up)
          g.color(p.rose).quad([x, 0.009, z - 0.34], [x - 0.34, 0.009, z], [x, 0.009, z + 0.34], [x + 0.34, 0.009, z], up)
        }
      }
    }
  }
  return g.build()
}

type Point = (u: number, y: number, depth?: number) => V3

// Painted rosettes like the big, multi-storey murals along Haji Lane.
function mural(g: Geo, point: Point, width: number, seed: number) {
  const radius = width * 0.45
  g.color(p.petrol).quad(point(-radius, 0, 0.05), point(radius, 0, 0.05), point(radius, 6.9, 0.05), point(-radius, 6.9, 0.05))
  for (let j = 0; j < 3; j++) {
    const h = [3.8, 1.15, 5.9][j],
      scale = j ? radius * 0.39 : radius,
      x = j ? (j === 1 ? -1 : 1) * radius * 0.6 : 0
    function tip(angle: number, len: number, d: number) {
      return point(x + scale * len * Math.cos(angle), h + scale * len * Math.sin(angle), 0.075 + j * 0.015 + d)
    }
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6 + seed
      g.color(p.mural[((k % 3) + seed + j) % p.mural.length]).quad(
        tip(a, 0.12, 0),
        tip(a - 0.24, 0.5, 0),
        tip(a, 0.97, 0),
        tip(a + 0.24, 0.5, 0),
      )
      g.color(p.mural[3]).tri(tip(a, 0, 0.005), tip(a, 0.23, 0.005), tip(a + Math.PI / 6, 0.23, 0.005))
    }
  }
}

// One opaque batch and one night-window batch for the whole run of party walls.
// Facade coordinates are metres along the wall, above paving and out from it.
export function buildTerrace(row: (typeof terraces)[number], index: number) {
  const { x, start, end, back, face } = row
  const g = new Geo(),
    windows = new Geo()
  const { count, width: w, awning: depth } = frontage(row, index)
  const normal: V3 = [face, 0, 0]
  for (let i = 0; i < count; i++) {
    const seed = i * 7 + index * 17 + Math.floor(i / 3)
    const z = start + (i + 0.5) * w
    const point: Point = (u, y, d = 0) => [x(z - u * face) + face * d, y, z - u * face]
    const color = p.plaster[seed % p.plaster.length]
    const trim = p.shutters[seed % p.shutters.length]
    const h = 7.45 + 0.32 * (seed % 4)
    const a = -w / 2,
      b = w / 2
    function panel(tint: string, u: number, y: number, du: number, dy: number, d: number, mesh = g) {
      const l = u - du / 2,
        r = u + du / 2
      mesh.color(tint).quad(point(l, y, d), point(r, y, d), point(r, y + dy, d), point(l, y + dy, d), normal)
    }
    panel(color, 0, 0, w, h, 0)
    const ridge = (u: number): V3 => [back, h + 1.3, z - u * face]
    g.color(seed % 3 ? p.brick : p.terra).quad(point(a, h, 0.42), point(b, h, 0.42), ridge(b), ridge(a), [0, 1, 0])
    for (const u of [a, b]) {
      g.color(color).quad(point(u, 0), [back, 0, z - u * face], ridge(u), point(u, h), [0, 0, -face * Math.sign(u)])
    }
    panel(p.limewash, 0, h - 0.31, w, 0.31, 0.12)
    panel(trim, 0, h - 0.4, w, 0.1, 0.08)
    const signed = shops.some(({ front }) => front.z === z && front.x === x(z))
    if (index < 3 && seed % 4 === 1 && !signed) {
      mural(g, point, w, seed)
      continue
    }
    panel(p.wood, 0, 0, w - 0.5, 3.05, 0.02)
    panel(p.glass, 0, 0.33, w - 0.88, 2.3, 0.04, seed % 4 ? windows : g)
    for (let j = -1; j <= 1; j++) {
      const u = w * j * 0.29
      panel(p.wood, u, 0, 0.1, 2.7, 0.065)
      panel(p.limewash, u, 4.12, 1.47, 2.66, 0.04)
      panel(trim, u, 4.23, 1.23, 2.38, 0.06)
      panel(p.glass, u, 4.34, 0.56, 2.17, 0.09, (seed + j) % 4 === 0 ? windows : g)
      for (let l = 0; l < 6; l++) {
        panel(p.shadow, u, 4.5 + l * 0.34, 1.16, 0.048, 0.075)
      }
      panel(trim, u, 5.41, 0.65, 0.09, 0.11)
    }
    if (signed) {
      // Set one entrance apart from the adjacent display glazing.
      const door = w * 0.145
      panel(p.limewash, door, 0.05, 1.35, 2.54, 0.08)
      panel(p.wood, door, 0.1, 1.19, 2.39, 0.095)
      panel(p.glass, door, 0.42, 1, 1.96, 0.11, windows)
      panel(p.ochre, door - 0.38, 0.89, 0.065, 0.55, 0.135)
      panel(p.sandstone, door, 0, 1.44, 0.11, 0.14)
    }
    // Arab Street textile shops hang lengths of patterned fabric in the doorway.
    if (index >= 3 && index <= 6 && (signed || i % 3 !== 0)) {
      for (let j = 0; j < 3; j++) {
        const u = -1.74 + j * 0.81
        const shade = p.mural[(seed + j) % p.mural.length]
        panel(p.limewash, u, 0.43, 0.76, 2.12, 0.16)
        panel(shade, u, 0.57, 0.67, 1.85, 0.18)
        for (const y of [0.79, 1.5, 2.18]) {
          g.color(trim).quad(point(u - 0.26, y, 0.2), point(u, y - 0.22, 0.2), point(u + 0.26, y, 0.2), point(u, y + 0.22, 0.2))
        }
      }
    }
    panel(p.limewash, 0, 3.74, w, 0.24, 0.12)
    for (let j = 0; j < 9; j++) {
      const l = a + (j * w) / 9,
        r = l + w / 9
      const c = j % 2 && seed % 3 ? p.limewash : trim
      g.color(c).quad(point(l, 3.5), point(r, 3.5), point(r, 2.97, depth), point(l, 2.97, depth), [0, 1, 0])
      g.quad(point(l, 2.78, depth), point(r, 2.78, depth), point(r, 2.97, depth), point(l, 2.97, depth), normal)
    }
    g.color(trim).quad(point(a, 3.48), point(b, 3.48), point(b, 2.95, depth), point(a, 2.95, depth), [0, -1, 0])
  }
  // The party walls become shopfronts again at the cross streets.
  for (const [z, direction] of [
    [start, -1],
    [end, 1],
  ]) {
    if (z < -10 || z > 154) continue
    const span = Math.abs(x(z) - back)
    const bays = Math.max(1, Math.round(span / 4))
    const bay = span / bays
    for (let j = 0; j < bays; j++) {
      const cx = x(z) - face * (j + 0.5) * bay
      const side: Point = (u, y, depth = 0) => [cx + direction * u, y, z + direction * depth]
      if ((index < 4 && j > 0) || (j === 3 && index === 10)) {
        mural(g, side, bay, index + j)
        continue
      }
      function panel(color: string, width: number, y: number, h: number, d: number, mesh = g) {
        const r = width / 2
        mesh.color(color).quad(side(-r, y, d), side(r, y, d), side(r, y + h, d), side(-r, y + h, d))
      }
      panel(p.limewash, bay, 3.83, 0.29, 0.07)
      panel(p.limewash, bay * 0.68, 4.42, 2.44, 0.04)
      panel(p.shutters[(index + j) % p.shutters.length], bay * 0.6, 4.56, 2.17, 0.06)
      for (let k = 0; k < 6; k++) panel(p.shadow, bay * 0.55, 4.8 + k * 0.31, 0.06, 0.09)
      panel(p.wood, bay * 0.89, 0, 2.65, 0.04)
      panel(p.glass, bay * 0.79, 0.34, 2.13, 0.07, j % 2 ? windows : g)
      panel(p.wood, 0.15, 0, 2.56, 0.11)
    }
  }
  return { masonry: g.build(), glass: windows.build(false) }
}
