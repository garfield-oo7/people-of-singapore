import { cap, Geo, walls } from '../build'
import { frontage, row, neighbourhoodEdge, shell, type Batch, type Front } from '../heritage/mesh'
import { p } from '../heritage/palette'
import type { Pt } from '../osm'
import { buildings, columns, court, entranceColumns, market, rotunda } from './layout'

function walkUp(g: Geo, f: Front, u: number, w: number, i: number) {
  const { panel, ledge, at } = f
  panel(u, 0, 0.01, w, 10.9, p.plaster)
  panel(u, 0, 0.04, w - 0.42, 3.25, p.shadow)
  panel(u, 0.26, 0.08, w - 0.74, 2.52, p.glass, i % 4 !== 1)
  for (let j = -2; j <= 2; j++) panel(u + j * w * 0.15, 0.1, 0.11, 0.095, 2.95, p.iron)
  ledge(u, 2.93, w - 0.12, 0.35, 1.35, p.awning[i % 4])
  for (let j = -3; j <= 3; j++) panel(u + (j * w) / 7, 2.93, 1.37, w * 0.058, 0.35, p.plaster)
  for (const base of [3.7, 7.2]) {
    panel(u, base + 0.64, 0.08, w * 0.79, 1.98, p.iron)
    for (let j = -2; j <= 2; j++) {
      const x = u + j * w * 0.15
      panel(x, base + 0.76, 0.096, w * 0.15 - 0.09, 1.72, p.sky, (i + base + j) % 3 < 1)
    }
    panel(u, base + 1.97, 0.105, w * 0.76, 0.095, p.iron)
    ledge(u, base + 2.7, w, 0.19, 0.65, p.plaster)
  }
  if (i % 4 === 2) {
    ledge(u, 3.6, 1.67, 8.75, 0.78, p.render[0])
    for (const y of [5.9, 9.5, 11.5])
      for (let j = 0; j < 12; j++) {
        const arc = (k: number, r: number) => at(u + r * Math.cos((k * Math.PI) / 6), y + r * Math.sin((k * Math.PI) / 6), 0.8)
        g.color(p.iron).quad(arc(j, 0.38), arc(j, 0.52), arc(j + 1, 0.52), arc(j + 1, 0.38))
        g.color(p.sky).tri(at(u, y, 0.8), arc(j, 0.38), arc(j + 1, 0.38))
      }
  }
}

// Project the long concrete shades past each end of the block on a radiused return.
function balconies(g: Geo, at: Front['at'], width: number) {
  const ring: Pt[] = []
  for (const side of [1, -1])
    for (let j = 0; j <= 9; j++) {
      const a = (side === 1 ? 0 : Math.PI / 2) + (j * Math.PI) / 18
      const [x, , z] = at(side * (width / 2 - 1.5) + Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1)
      ring.push([x, z])
    }
  for (const y of [3.5, 7, 10.65]) {
    shell(g, ring, y, y + 0.13, p.plaster)
    cap(g.color(p.sill), ring, y, false)
    walls(g.color(p.rail), ring, y + 0.13, () => y + 0.19)
    walls(g.color(p.plaster), ring, y + 0.19, () => y + 0.24)
    cap(g, ring, y + 0.24)
    if (y < 10) {
      walls(g.color(p.plaster), ring, y + 0.24, () => y + 0.86)
      walls(g.color(p.rail), ring, y + 0.86, () => y + 0.95)
    }
  }
}

// Curved art deco entrance, horizontal sunshades and glazed clerestory.
// All fascia work is above the open aisle. The street-level walk stays clear.
function marketEntrance(g: Geo) {
  const { x, z, radius, yaw } = rotunda
  const at = (a: number, r: number, y: number): [number, number, number] =>
    [x + r * Math.sin(a), y, z + r * Math.cos(a)]
  const segments = 32
  for (let i = 0; i < segments; i++) {
    const a = yaw - 0.91 + 1.82 * i / segments, b = a + 1.82 / segments
    const wall = (r: number, y: number, top: number, colour: string) =>
      g.color(colour).quad(at(a,r,y), at(b,r,y), at(b,r,top), at(a,r,top))
    const slab = (r: number, y: number, h: number, colour: string) => {
      wall(r, y, y+h, colour)
      g.color(p.sill).quad(at(a,12,y), at(b,12,y), at(b,r,y), at(a,r,y), [0,-1,0])
      g.color(colour).quad(at(a,11.8,y+h), at(b,11.8,y+h), at(b,r,y+h), at(a,r,y+h), [0,1,0])
    }
    slab(radius+0.55, 3.82, 0.22, p.plaster)
    wall(radius+0.12, 4.04, 5.63, p.plaster)
    wall(radius+0.17, 4.13, 4.26, p.market)
    wall(radius, 5.63, 8.35, p.shadow)
    for (let n = 0; n < 10; n++) {
      const y = 5.72 + n * 0.26
      g.color(p.sill).quad(at(a,radius+0.18,y), at(b,radius+0.18,y), at(b,radius,y+0.15), at(a,radius,y+0.15))
    }
    wall(radius+0.12, 8.35, 9.85, p.plaster)
    wall(radius-0.3, 9.85, 11.04, p.sky)
    slab(radius+0.7, 11.04, 0.22, p.iron)

    for (const [r,y,top] of [[radius+0.21,5.63,8.35],[radius-0.26,9.85,11.04]]) {
      g.color(p.plaster).quad(at(a,r,y), at(a+0.005,r,y), at(a+0.005,r,top), at(a,r,top))
    }
  }
  const roof: Pt[] = Array.from({ length: 32 }, (_, i) => [x + Math.sin(i*Math.PI/16)*12, z + Math.cos(i*Math.PI/16)*12])
  cap(g.color(p.sill), roof, 11.24)
  walls(g.color(p.plaster), roof.reverse(), 8.7, () => 11.25)
}

function marketHall({ solid: g, windows }: Batch) {
  // A covered aisle surrounds the air well. Reverse the inner winding so the
  // inside of the deck and its parapet are visible from the tables below.
  const inside = [...court].reverse()
  for (const [floor, top] of [
    [4.1, 4.64],
    [8.3, 8.72],
  ]) {
    cap(g.color(p.plaster), market, floor, false, undefined, [court])
    cap(g.color(p.sill), market, top, true, undefined, [court])
    for (const ring of [market, inside]) {
      walls(g.color(p.market), ring, floor, () => top)
      walls(g.color(p.plaster), ring, top, () => top + 0.8)
      walls(g.color(p.rail), ring, top + 0.8, () => top + 0.97)
    }
  }
  for (const [x, z] of columns) {
    const post: Pt[] = [
      [x - 0.22, z - 0.22],
      [x + 0.22, z - 0.22],
      [x + 0.22, z + 0.22],
      [x - 0.22, z + 0.22],
    ]
    const entrance = entranceColumns.some(([cx, cz]) => cx === x && cz === z)
    if (entrance) shell(g, post, 0, 1.16, p.awning[0])
    shell(g, post, entrance ? 1.16 : 0, 8.32, p.plaster)
  }
  const { panel, ledge } = frontage({ solid: g, windows }, -6, 3, Math.PI / 2)
  for (let n = -4; n <= 4; n++) {
    panel(n * 8, 5.64, -3.5, 7.65, 2.55, p.glass, n % 2 === 0)
    for (const side of [-1, 1]) {
      ledge(n * 8 + side * 3.68, 5.6, 0.19, 2.7, 0.24, p.apron)
      panel(n * 8 + side * 1.84, 5.62, -3.4, 0.1, 2.62, p.iron)
    }
  }
  ledge(33, 3.83, 9, 0.24, 2.15, p.market)
  ledge(0, 3.84, 17, 0.24, 2.35, p.market)
  ledge(0, 7.87, 16, 0.23, 1.3, p.plaster)
}

export function estate(batch: Batch) {
  neighbourhoodEdge(batch, 4)
  buildings.forEach((b, i) => {
    if (b.kind !== 'flat') return row(batch, b, i)
    row(batch, b, i, walkUp)
    const x = (b.x0 + b.x1) / 2,
      z = (b.z0 + b.z1) / 2
    const side = Math.abs(Math.sin(b.yaw)) > 0.5
    const depth = side ? b.x1 - b.x0 : b.z1 - b.z0
    const front = frontage(batch, x + (Math.sin(b.yaw) * depth) / 2, z + (Math.cos(b.yaw) * depth) / 2, b.yaw)
    balconies(batch.solid, front.at, side ? b.z1 - b.z0 : b.x1 - b.x0)
  })
  marketHall(batch)
  marketEntrance(batch.solid)
}
