import { cap, Geo, ribbon, walls } from '../build'
import type { Pt } from '../osm'
import { p } from './palette'
import { onStreet, type DistrictLayout, type Plot, type Street } from './layout'

export type Batch = { solid: Geo; windows: Geo }

// Break kerb paint at each junction. Keep the open stretches as long quads.
export function roadPaint(g: Geo, layout: DistrictLayout, road: Street, pts: readonly Pt[], off = 0) {
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i - 1],
      dx = pts[i][0] - x,
      dz = pts[i][1] - z
    const len = Math.hypot(dx, dz),
      steps = Math.ceil(len / 0.5)
    let start = -1
    const at = (j: number): Pt => [x + dx * (j / steps) + (off * dz) / len, z + dz * (j / steps) - (off * dx) / len]
    for (let j = 0; j <= steps; j++) {
      const [a, b] = at(j)
      const junction = layout.paths.some((p) => p !== road && !p.foot && onStreet(a, b, p, 0.45))
      const crossing = layout.crossings.some(([cx, cz]) => Math.abs(b - cz) < 1.95 && Math.abs(a - cx) <= layout.paths[0].width / 2 + 0.5)
      const clear = !junction && !crossing
      if (clear && start < 0) start = j
      if (start < 0 || (clear && j < steps)) continue
      const end = clear ? j : j - 1
      // A single free sample between the crossing and junction cannot hold a stripe.
      if (end > start) ribbon(g, [at(start), at(end)], off === 0 ? 0.12 : 0.084, 0.009)
      start = -1
    }
  }
}

/** Local +Z faces the street. Architectural details share two buffers with all other façades. */
export function frontage(batch: Batch, x: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const at = (u: number, y: number, d: number): [number, number, number] => [x + u * c + d * s, y, z - u * s + d * c]
  const g = batch.solid
  function panel(u: number, y: number, d: number, w: number, h: number, color: string, lit = false) {
    const a = u - w / 2,
      b = u + w / 2
    const geo = lit ? batch.windows : g
    geo.color(color).quad(at(a, y, d), at(b, y, d), at(b, y + h, d), at(a, y + h, d))
  }
  function ledge(u: number, y: number, w: number, h: number, d: number, color: string) {
    const a = u - w / 2,
      b = u + w / 2
    panel(u, y, d, w, h, color)
    g.quad(at(a, y + h, d), at(b, y + h, d), at(b, y + h, 0), at(a, y + h, 0))
    g.quad(at(a, y, 0), at(b, y, 0), at(b, y, d), at(a, y, d))
    for (const t of [a, b]) g.quad(at(t, y, 0), at(t, y, d), at(t, y + h, d), at(t, y + h, 0), [Math.sign(t - u) * c, 0, -Math.sign(t - u) * s])
  }
  return { at, panel, ledge }
}
export type Front = ReturnType<typeof frontage>

export function shell(g: Geo, ring: Pt[], bottom: number, height: number, color: string, roof = color) {
  walls(g.color(color), ring, bottom, () => height)
  cap(g.color(roof), ring, height)
}

function blinds(f: Front, u: number, base: number, w: number, lit: boolean) {
  f.panel(u, base, 0.035, w, 1.6, p.iron)
  f.panel(u, base + 0.09, 0.05, w - 0.18, 1.42, p.sky, lit)
  f.panel(u, base, 0.075, 0.085, 1.6, p.iron)
  f.panel(u, base + 1.12, 0.08, w, 0.08, p.iron)
}

function shopWindow(f: Front, u: number, w: number, i: number) {
  const door = u - w * 0.28
  f.panel(u, 0, 0.05, w - 0.2, 3.48, p.timber[i % 8])
  f.panel(door, 0.06, 0.08, 1.3, 2.6, p.iron)
  f.panel(door, 0.3, 0.1, 1.12, 2.25, p.glass, true)
  f.panel(door + 0.47, 0.92, 0.12, 0.05, 0.44, p.plaster)
  f.panel(u + w * 0.16, 0.4, 0.08, w * 0.55, 2.26, p.glass, i % 3 !== 0)
  f.panel(u + w * 0.16, 0.4, 0.1, 0.07, 2.26, p.iron)
  f.ledge(u, 2.83, w - 0.07, 0.32, 1.09, p.awning[i % 4])
}

function counter(f: Front, u: number, w: number, i: number) {
  f.panel(u, 0.04, 0.05, w - 0.35, 2.95, p.shadow)
  f.panel(u, 1.25, 0.07, w - 0.7, 1.22, p.glass, i % 3 !== 0)
  f.panel(u, 0, 0.09, w - 0.4, 0.94, p.render[i % 5])
  f.ledge(u, 0.91, w - 0.25, 0.12, 0.24, p.wood)
  for (let j = 0; j < 6; j++) {
    const x = u + (j - 2.5) * w * 0.115
    f.panel(x, 1.04, 0.15, w * 0.093, 0.23 + (j % 3) * 0.08, p.awning[(j + i) % 4])
    f.panel(x, 2.23, 0.14, w * 0.1, 0.45, p.plaster)
    f.panel(x, 2.37, 0.16, w * 0.066, 0.09, p.awning[i % 4])
  }
  f.ledge(u, 2.83, w - 0.07, 0.32, 1.08, p.awning[i % 4])
  for (let j = 0; j < 5; j++) f.panel(u + (j - 2) * w * 0.2, 2.83, 1.09, w * 0.085, 0.32, p.plaster)
}

/** Flat or gently pitched terraces. Back lanes get their own windows and service doors. */
export function row(batch: Batch, b: Plot, index: number, decorate?: (g: Geo, f: Front, u: number, w: number, i: number) => void) {
  const { x0, x1, z0, z1, yaw, units, levels, kind } = b
  const g = batch.solid
  const dx = x1 - x0,
    dz = z1 - z0,
    side = Math.abs(Math.sin(yaw)) > 0.5
  const width = side ? dz : dx,
    depth = side ? dx : dz,
    w = width / units
  const x = (x0 + x1) / 2,
    z = (z0 + z1) / 2
  const face = (angle: number, d: number) => frontage(batch, x + (Math.sin(angle) * d) / 2, z + (Math.cos(angle) * d) / 2, angle)
  const front = face(yaw, depth),
    back = face(yaw + Math.PI, depth)
  const h = levels * 3.5 + 0.4
  const tiled = kind === 'terrace' || kind === 'peranakan' || kind === 'shop'
  shell(g, b.poly, 0, h, p.render[index % 5], tiled ? p.clay : p.sill)
  if (tiled) {
    for (const { at } of [front, back]) {
      g.color(p.clay).quad(at(-width / 2, h, 0.17), at(width / 2, h, 0.17), at(width / 2, h + 1.9, -depth / 2), at(-width / 2, h + 1.9, -depth / 2))
      for (const u of [-width / 2, width / 2])
        g.color(p.tile).tri(at(u, h, 0.17), at(u, h + 1.9, -depth / 2), at(u, h, -depth / 2), [
          Math.sign(u) * Math.cos(yaw),
          0,
          -Math.sign(u) * Math.sin(yaw),
        ])
    }
  }
  for (let j = 0; j < units; j++) {
    const i = index * 7 + j,
      u = (j + 0.5) * w - width / 2
    back.panel(u, 0, 0.03, 1.25, 2.5, p.timber[i % 8])
    for (let k = 1; k < levels; k++) blinds(back, u, k * 3.5 + 1, 2.2, i % 4 === 0)
    if (decorate) {
      decorate(g, front, u, w, i)
      continue
    }
    if (kind === 'shop') shopWindow(front, u, w, i)
    else if (kind === 'stall') counter(front, u, w, i)
    else {
      front.panel(u, 0, 0.01, w, 3.5, p.render[i % 5])
      front.panel(u - w * 0.21, 0, 0.04, 1.24, 2.7, p.timber[i % 8])
      blinds(front, u + w * 0.17, 0.94, w * 0.43, i % 4 === 0)
    }
    for (let k = 1; k < levels; k++) {
      front.panel(u, k * 3.5, 0.01, w, 3.5, p.render[i % 5])
      blinds(front, u, k * 3.5 + 0.95, w * 0.62, (i + k) % 3 === 0)
    }
  }
  if (!decorate) front.ledge(0, h - 0.3, width + 0.15, 0.3, 0.5, tiled ? p.tile : p.plaster)
  for (const sign of [-1, 1]) {
    const end = face(yaw + (sign * Math.PI) / 2, width)
    for (let j = 0; j < Math.floor(depth / 5); j++)
      for (let k = 0; k < levels; k++) blinds(end, (j + 0.5) * 5 - depth / 2, k * 3.5 + 1, 1.9, (j + k + index) % 5 === 0)
  }
}

// Low-detail silhouettes beyond the playable streets keep the short map
// window from ending against empty pavement when looking down a long road.
export function neighbourhoodEdge(batch: Batch, levels: number) {
  for (let i = 0; i < 4; i++) {
    const yaw = (i * Math.PI) / 2,
      c = Math.cos(yaw),
      s = Math.sin(yaw)
    for (let j = -8; j <= 8; j++) {
      const n = 17 * i + j + 8,
        dist = 168 + ((n * 7) % 5) * 3
      const x = j * 21 * c - dist * s,
        z = -j * 21 * s - dist * c
      const { at, panel } = frontage(batch, x, z, yaw)
      const h = 3.3 * (levels + ((n * 3) % 4))
      const ring: Pt[] = [
        [-11, -18],
        [11, -18],
        [11, 0],
        [-11, 0],
      ].map(([u, d]) => {
        const [a, , b] = at(u, 0, d)
        return [a, b]
      })
      shell(batch.solid, ring, 0, h, p.render[n % 5], p.sill)
      for (let y = 1; y < h - 2; y += 3.3) panel(0, y, 0.1, 19, 1.5, p.sky)
      panel(0, h - 0.48, 0.09, 22, 0.48, n % 2 ? p.tile : p.sill)
    }
  }
}
