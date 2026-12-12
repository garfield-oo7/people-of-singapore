import { C } from '@/lib/palette'
import { BASE } from '../../layout'
import { cap, type Geo } from '../build'
import type { Pt } from '../osm'
import { SG } from '../palette'
import { CRAIG_VERGE, GF, type Frontage } from './layout'
import { CHAMPION_BOLO_BUN, CRAIG_CORNER, TANJONG_PAGAR_94 } from './overrides'

// Green glazed pantiles visible on the first three frontages in the Craig Road still.
const projections = new Map([[CRAIG_CORNER, 1.25], [172814227, 0.98], [172814330, 0.82], [CHAMPION_BOLO_BUN, 0.95], [TANJONG_PAGAR_94, 0.95]])
const greenGlaze = [SG.CRAIG_TILE_DARK, SG.CRAIG_TILE_MID, SG.CRAIG_TILE_LIGHT]

const blueGlaze = [C.GLASS, SG.TOWER_GLASS, C.WALL_POWDER]

export function glazedCanopy(g: Geo, f: Frontage) {
  const depth = projections.get(f.b.id)
  if (!depth) return
  const blue = f.b.id === CHAMPION_BOLO_BUN
  const tileGlaze = blue ? blueGlaze : greenGlaze
  const at = ([x, z]: Pt, [dx, dz]: Pt, d: number): Pt => [x + dx * d, z + dz * d]
  const corner = at(f.o, f.ux, f.width)
  const along = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  const roof = (a: Pt, b: Pt, e: Pt, h: Pt, normal: Pt, width: number) => {
    const tiles = Math.round(width / 0.22)
    const peak = GF + 0.13
    const lip = GF - 0.23
    for (let i = 0; i < tiles * 2; i++) {
      const t = i / (tiles * 2), u = (i + 1) / (tiles * 2)
      const p = along(a, b, t), q = along(a, b, u), v = along(e, h, t), w = along(e, h, u)
      const y0 = lip + (i % 2) * 0.085, y1 = lip + ((i + 1) % 2) * 0.085
      g.color(tileGlaze[i % tileGlaze.length])
      g.quad([p[0], peak, p[1]], [q[0], peak, q[1]], [w[0], y1, w[1]], [v[0], y0, v[1]], [0, 1, 0])
      g.color(blue ? C.GLASS : SG.CRAIG_CANOPY_FASCIA)
      g.quad([v[0], lip - 0.14, v[1]], [w[0], lip - 0.14, w[1]], [w[0], y1, w[1]], [v[0], y0, v[1]], [normal[0], 0, normal[1]])
    }
    g.quad([a[0], peak - 0.1, a[1]], [b[0], peak - 0.1, b[1]], [h[0], lip - 0.14, h[1]], [e[0], lip - 0.14, e[1]], [0, -1, 0])
  }
  const firstLip = at(f.o, f.out, depth)
  const last = f.b.poly.at(-1)
  if (f.b.id !== CRAIG_CORNER || !last) {
    roof(f.o, corner, firstLip, at(corner, f.out, depth), f.out, f.width)
    return
  }
  const length = Math.hypot(last[0] - corner[0], last[1] - corner[1])
  const side: Pt = [(last[0] - corner[0]) / length, (last[1] - corner[1]) / length]
  const out: Pt = [-side[1], side[0]]
  const miter = depth / (1 + f.out[0] * out[0] + f.out[1] * out[1])
  const cornerLip = at(at(corner, f.out, miter), out, miter)
  const end = at(corner, side, 2.65)
  roof(f.o, corner, firstLip, cornerLip, f.out, f.width)
  roof(corner, end, cornerLip, at(end, out, depth), out, 2.65)
}

export function craigVergeBeds(g: Geo) {
  g.color(SG.CRAIG_VERGE_GRASS)
  for (const { x, z, hx, hz } of CRAIG_VERGE) {
    const bed: Pt[] = Array.from({ length: 10 }, (_, i) => {
      const a = i * Math.PI / 5
      return [x + hx * Math.cos(a), z + hz * Math.sin(a)]
    })
    cap(g, bed, BASE + 0.025)
  }
}
