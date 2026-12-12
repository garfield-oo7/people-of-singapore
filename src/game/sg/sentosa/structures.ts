import { Vector3 } from 'three'
import type { V3 } from '../../world/kit'
import { Geo } from '../build'
import { deckLength, deckY, halfDeck, parasols, sandY, towers } from './layout'
import { beach as p } from './palette'

// Bake the boards, diagonal braces and cables into one vertex-coloured mesh.
function beam(g: Geo, a: V3, b: V3, w: number, h = w) {
  const axis = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
  const side = new Vector3().crossVectors(axis, Math.abs(axis.y) > 0.99 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize()
  const up = new Vector3().crossVectors(axis, side)
  function ring(start: V3) {
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([s, t]) =>
      new Vector3(...start)
        .addScaledVector(side, (s * w) / 2)
        .addScaledVector(up, (t * h) / 2)
        .toArray(),
    )
  }
  const u = ring(a),
    v = ring(b)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    g.quad(u[i], u[j], v[j], v[i])
  }
  g.quad(u[0], u[3], u[2], u[1])
  g.quad(v[0], v[1], v[2], v[3])
}

function bridge(g: Geo) {
  const n = 312
  for (let i = 0; i < n; i++) {
    const z = ((i + 0.5) * deckLength) / n
    beam(g.color(p.boards[i % 5]), [-halfDeck, deckY(z) - 0.055, z], [halfDeck, deckY(z) - 0.055, z], deckLength / n - 0.009, 0.11)
  }
  for (const z of [16, 80]) {
    for (const x of [-1.82, 1.82]) {
      beam(g.color(p.timber), [x, 0, z], [x, 7.5, z], 0.43)
      for (const y of [1.8, 2.5, 6.6, 7.3]) beam(g.color(p.trim), [x, y, z], [x, y + 0.12, z], 0.48)
    }
    beam(g.color(p.beam), [-2.4, 6.8, z], [2.4, 6.8, z], 0.38, 0.44)
    beam(g.color(p.tile), [-2.7, 7.16, z], [2.7, 7.16, z], 0.65, 0.18)
  }
  const cable = (z: number) => 4.12 + 3.06 * ((z - 48) / 32) ** 2
  for (const x of [-1.48, 1.48]) {
    for (let i = 0; i < 104; i++) {
      const a = (i * deckLength) / 104,
        b = ((i + 1) * deckLength) / 104
      const ya = deckY(a),
        yb = deckY(b)
      beam(g.color(p.timber), [x, ya - 0.13, a], [x, yb - 0.13, b], 0.18)
      beam(g.color(p.rope), [x, ya + 1.13, a], [x, yb + 1.13, b], 0.077)
      beam(g.color(p.cable), [x, ya + 0.18, a], [x, yb + 0.18, b], 0.046)
      beam(g.color(p.timber), [x, ya, a], [x, ya + 1.18, a], i % 3 ? 0.038 : 0.083)
      beam(g.color(p.rope), [x, ya + 0.2, a], [x, yb + 1.1, b], 0.025)
      beam(g, [x, ya + 1.1, a], [x, yb + 0.2, b], 0.025)
    }
    for (let a = 16; a < 80; a += 2) {
      beam(g.color(p.cable), [x, cable(a), a], [x, cable(a + 2), a + 2], 0.095)
      beam(g, [x, deckY(a), a], [x, cable(a), a], 0.046)
    }
    beam(g, [x, 7.18, 16], [x, 0, 0], 0.09)
    beam(g, [x, 7.18, 80], [x, 0, deckLength], 0.09)
  }
}

function tower(g: Geo, { x, z, width, height }: (typeof towers)[number]) {
  const s = width / 2
  const point = (face: number, a: number, y: number, b: number): V3 => {
    const cos = Math.cos((face * Math.PI) / 2),
      sin = Math.sin((face * Math.PI) / 2)
    return [x + a * cos + b * sin, y, z + b * cos - a * sin]
  }
  for (let face = 0; face < 4; face++) {
    const corner = (a: number, y: number, b = s - 0.7) => point(face, a, y, b)
    for (const dx of [-s + 0.7, 0]) beam(g.color(p.timber), corner(dx, 0), corner(dx, height - 3.8), 0.46)
    // The walk goes between the towers. Close the plinth at the actual edge of the path.
    const base = (dx: number, y: number) => corner(dx, y, s - 0.1)
    beam(g.color(p.beam), base(-s, 0.32), base(s, 0.32), 0.2, 0.55)
    for (let i = -9; i <= 9; i++) beam(g.color(p.timber), base(i / 1.8, 0.55), base(i / 1.8, 1.38), 0.11)
    beam(g.color(p.trim), base(-s, 1.38), base(s, 1.38), 0.2, 0.13)
    for (const y of [5.1, 9.1]) {
      beam(g.color(p.beam), corner(-s, y), corner(s, y), 0.75, 0.38)
      for (const dy of [0.32, 1.35]) beam(g.color(p.timber), corner(-s + 0.5, y + dy), corner(s - 0.5, y + dy), 0.16)
      for (let j = -4; j <= 4; j++) beam(g.color(p.beam), corner(j, y), corner(j, y + 1.4), 0.12)
      if (y < 9) for (const d of [-1, 1]) beam(g.color(p.timber), corner(0, y + 1.5), corner(d * (s - 0.7), y + 3.8), 0.2)
    }
    const eave = s + 0.8
    // Both roof tiers need soffits. The walk up the bridge sees the underside.
    const roof = (bottom: number, radius: number, top: number, ridge: number) => {
      const a = corner(-radius, bottom, radius), b = corner(radius, bottom, radius)
      const c = corner(ridge, top, ridge), d = corner(-ridge, top, ridge)
      g.color(face % 2 ? p.tile : p.tileLight).quad(a, b, c, d, [0, 1, 0])
      g.color(p.timber).quad(a, b, c, d, [0, -1, 0])
      beam(g.color(p.tileDark), a, b, 0.25)
      beam(g.color(p.tile), a, d, 0.18)
      for (let i = 1; i < 6; i++) {
        const t = i / 6
        const w = radius + (ridge - radius) * t, y = bottom + (top - bottom) * t
        beam(g.color(p.tileDark), corner(-w, y, w), corner(w, y, w), 0.055)
      }
    }
    roof(height - 4, eave, height - 1.85, 1.9)
    g.color(p.beam).quad(corner(-1.9, height - 1.85, 1.9), corner(1.9, height - 1.85, 1.9),
      corner(1.9, height - 0.95, 1.9), corner(-1.9, height - 0.95, 1.9))
    roof(height - 1, 2.65, height, 0.18)
  }
  for (const y of [5.1, 9.1]) {
    beam(g.color(p.beam), [x, y - 0.07, z - s], [x, y - 0.07, z + s], width, 0.14)
    beam(g.color(p.beam), [x, y, z], [x, y + 3.9, z], 0.6)
    for (let i = 0; i < (y === 5.1 ? 24 : 19); i++)
      beam(g.color(p.timber), [x - 1.2, y - 0.21 * i, z - 3.4 + i * 0.31], [x + 1.2, y - 0.21 * i, z - 3.4 + i * 0.31], 0.38, 0.14)
  }
  beam(g.color(p.tileDark), [x, height - 0.09, z], [x, height + 0.06, z], 0.42)
}
function sunshade(g: Geo, x: number, z: number, colour: string) {
  beam(g.color(p.timber), [x, sandY, z], [x, 2.7, z], 0.075)
  beam(g.color(p.beam), [x - 0.85, 0.53, z], [x + 0.85, 0.53, z], 0.85, 0.14)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      b = a + Math.PI / 6
    const edge = (angle: number, y: number): V3 => [x + 1.65 * Math.cos(angle), y, z + 1.65 * Math.sin(angle)]
    const peak: V3 = [x, 2.76, z]
    g.color(i % 2 ? colour : p.ivory)
    g.tri(edge(a, 2.25), edge(b, 2.25), peak, [0, 1, 0])
    g.tri(edge(b, 2.25), edge(a, 2.25), peak, [0, -1, 0])
    g.quad(edge(a, 2.25), edge(b, 2.25), edge(b, 2.09), edge(a, 2.09), [Math.cos(a), 0, Math.sin(a)])
  }
}

export function buildStructures() {
  const g = new Geo()
  bridge(g)
  parasols.forEach(([x, z], i) => sunshade(g, x, z, [p.tileLight, p.turquoise, p.flag][i % 3]))
  for (const t of towers) tower(g, t)
  beam(g.color(p.timber), [-5, 5.1, 105.5], [5, 5.1, 104.4], 2.2, 0.4)
  for (const offset of [-1, 1]) {
    beam(g.color(p.beam), [-5, 6.4, 105.5 + offset], [5, 6.4, 104.4 + offset], 0.16)
    for (let x = -4; x <= 4; x++) {
      const z = 104.95 + offset - x * 0.11
      beam(g, [x, 5.1, z], [x, 6.4, z], 0.11)
    }
  }
  return g.build()
}
