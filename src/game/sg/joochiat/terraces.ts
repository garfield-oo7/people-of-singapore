import type { Geo } from '../build'
import { row, neighbourhoodEdge, type Front, type Batch } from '../heritage/mesh'
import { p } from '../heritage/palette'
import { east, plot } from '../heritage/layout'
import { buildings } from './layout'

// Recess the house inside its parcel so the front gate stays on the existing
// collision boundary and the whole five-foot way remains walkable.
const yard = 1.65
function garden(f: Front, u: number, w: number, wall: string) {
  const { panel } = f
  const depth = yard - 0.05
  for (const side of [-1, 1]) {
    const x = u + side * (w / 4 + 0.47)
    const width = w / 2 - 0.94
    panel(x, 0, depth, width, 0.88, wall)
    panel(x, 0.88, depth + 0.025, width, 0.12, p.plaster)
    for (const edge of [0.94, w/2-0.14]) {
      const post = u + side * edge
      panel(post, 0, yard, 0.27, 1.7, p.plaster)
      panel(post, 1.7, yard, 0.36, 0.14, p.sill)
      panel(post, 0.23, yard+0.01, 0.11, 1.16, wall)
    }
    for (let j = -3; j <= 3; j++) panel(x + j*width/8, 1, depth, 0.035, 0.46, p.iron)
    panel(x, 1.44, depth, width, 0.05, p.iron)
  }
  for (let j = -6; j <= 6; j++) panel(u + j*0.128, 0.05, depth, 0.046, 1.31, p.plaster)
  for (const y of [0.14, 1.24]) panel(u, y, depth + 0.01, 1.75, 0.07, p.plaster)
}

// Koon Seng Road. Three arched upper bays, folded timber louvres and a
// geometric floral tile dado distinguish these homes from the shop rows.
function peranakan(g: Geo, f: Front, u: number, w: number, i: number) {
  const { panel, ledge, at } = f
  const wall = p.pastels[i % 8],
    wood = p.timber[i % 8],
    trim = p.plaster
  garden(f, u, w, wall)
  g.color(p.sill).quad(at(u-w/2,0.04,0), at(u+w/2,0.04,0), at(u+w/2,0.04,yard), at(u-w/2,0.04,yard), [0,1,0])
  panel(u, 0, 0.012, w, 7.4, wall)
  for (const side of [-1, 1]) {
    const edge = u + side * (w / 2 - 0.15)
    ledge(edge, 0, 0.22, 7.5, 0.23, trim)
    for (const y of [0.1, 3.1, 6.73]) ledge(edge, y, 0.32, 0.25, 0.31, trim)
  }
  ledge(u, 3.44, w, 0.24, 0.39, trim)
  ledge(u, 3.78, w, 0.1, 0.31, wood)
  ledge(u, 7.1, w, 0.25, 0.49, trim)
  ledge(u, 7.36, w, 0.16, 0.52, p.tile)
  panel(u, 0.02, 0.07, 1.64, 3.05, trim)
  panel(u, 0.02, 0.09, 1.44, 2.93, wood)
  panel(u, 2.4, 0.11, 1.31, 0.39, p.glass, true)
  for (const side of [-1, 1]) {
    for (const y of [0.24, 1.39]) panel(u + side * 0.34, y, 0.13, 0.5, 0.85, p.wood)
    const x = u + side * w * 0.31
    panel(x, 0.88, 0.04, 1.18, 2.08, trim)
    panel(x, 1.02, 0.06, 0.97, 1.79, wood)
    for (let j = -2; j <= 2; j++) panel(x + j * 0.165, 1.12, 0.09, 0.087, 1.53, p.glass)
    ledge(x, 0.85, 1.26, 0.14, 0.24, trim)
  }
  // Low porcelain pots and flowering foliage just inside the projecting pilasters.
  for (const side of [-1, 1]) {
    const x = u + side * (w / 2 - 0.33)
    ledge(x, 0, 0.43, 0.46, 0.32, p.timber[(i + 3) % 8])
    ledge(x, 0.46, 0.48, 0.09, 0.35, trim)
    for (let j = -3; j <= 3; j++) {
      const tip = x + j * 0.125,
        y = 0.96 + 0.18 * Math.sin(i + j)
      g.color(j % 2 ? p.leaf : p.grass).tri(at(x - 0.09, 0.55, 0.26), at(x + 0.09, 0.55, 0.26), at(tip, y, 0.32))
      if (j % 2) panel(tip, y - 0.06, 0.33, 0.11, 0.11, i % 2 ? p.flower : p.apron)
    }
  }
  for (let j = -1; j <= 1; j++) {
    const x = u + j * w * 0.285
    panel(x, 4.27, 0.045, 1.3, 1.9, trim)
    panel(x, 4.39, 0.07, 0.94, 1.76, p.glass, (i + j) % 3 !== 0)
    panel(x, 4.39, 0.082, 0.07, 1.76, wood)
    for (let k = 0; k < 8; k++) {
      const arc = (n: number, r: number) => at(x + Math.cos((n * Math.PI) / 8) * r, 6.15 + Math.sin((n * Math.PI) / 8) * r, 0.09)
      g.color(p.glass).tri(at(x, 6.15, 0.09), arc(k, 0.46), arc(k + 1, 0.46))
      g.color(trim).quad(arc(k, 0.46), arc(k, 0.65), arc(k + 1, 0.65), arc(k + 1, 0.46))
    }
    for (const side of [-1, 1]) {
      const sx = x + side * 0.51
      panel(sx, 4.31, 0.12, 0.34, 1.84, wood)
      for (let k = 0; k < 8; k++) panel(sx, 4.46 + k * 0.2, 0.14, 0.28, 0.04, p.shadow)
    }
    ledge(x, 4.15, 1.29, 0.14, 0.23, trim)
  }
  for (const y of [0.25, 0.6, 3.25])
    for (let j = 0; j < 12; j++) {
      const x = u + ((j - 5.5) * (w - 0.55)) / 12
      if (y < 1 && Math.abs(x - u) < 1) continue
      panel(x, y - 0.155, 0.06, 0.31, 0.31, trim)
      g.color(wood).quad(at(x - 0.14, y, 0.07), at(x, y - 0.14, 0.07), at(x + 0.14, y, 0.07), at(x, y + 0.14, 0.07))
      panel(x, y - 0.047, 0.08, 0.094, 0.094, wall)
    }
}

export function terraces(batch: Batch) {
  neighbourhoodEdge(batch, 2)
  buildings.forEach((b, i) => {
    if (b.kind !== 'peranakan') return row(batch, b, i)
    const left = b.yaw === east
    const house = plot(b.kind, left ? b.x0 : b.x0 + yard, b.z0, left ? b.x1 - yard : b.x1, b.z1, b.yaw, b.units)
    row(batch, house, i, peranakan)
  })
}
