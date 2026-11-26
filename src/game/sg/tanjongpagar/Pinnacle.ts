import * as THREE from 'three'
import { cap, walls, type Geo } from '../build'
import type { OsmBuilding, Pt } from '../osm'
import { SG } from '../palette'
import { TP_OSM } from './osm.generated'

// Cantonment Road 1A to 1G, with their mapped rooftop strips.
const blocks = [
  { tower: 97585681, roof: 325836610 },
  { tower: 97585687, roof: 325836606 },
  { tower: 97585679, roof: 325829316 },
  { tower: 97585684, roof: 325836607 },
  { tower: 97585685, roof: 325836605 },
  { tower: 97585682, roof: 325836608 },
  { tower: 97585683, roof: 325829315 },
]
// The separate upper wrap on 1C is also represented by the new roof geometry.
export const pinnacleParts: ReadonlySet<number> = new Set([...blocks.flatMap(({ tower, roof }) => [tower, roof]), 325829318])

// ARC Studio and Bob T's February 2019 photo establish the storeys and profile.
// Metre heights and widths are approximations within the mapped tower elevations.
const decks = [
  { bottom: 75.7, top: 79, width: 7.2 },
  { bottom: 146, top: 150.35, width: 8.5 },
]
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])
const at = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

function stripEnds(poly: readonly Pt[]): [Pt, Pt] {
  const ends = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length]
    return { length: dist(a, b), mid: at(a, b, 0.5) }
  }).sort((a, b) => a.length - b.length)
  const [a, b] = [ends[0].mid, ends[1].mid]
  // Embed the ends far enough to seat the whole span within each concrete tower.
  const inset = 4 / dist(a, b)
  return [at(a, b, inset), at(b, a, inset)]
}

function skybridge(g: Geo, a: Pt, b: Pt, { bottom, top, width }: (typeof decks)[number]) {
  const length = dist(a, b)
  const nx = (b[1] - a[1]) / length
  const nz = -(b[0] - a[0]) / length
  const rectangle = (start: number, end: number, left: number, right: number): Pt[] => {
    const p = at(a, b, start), q = at(a, b, end)
    return [[p[0] + nx * right, p[1] + nz * right], [q[0] + nx * right, q[1] + nz * right],
      [q[0] + nx * left, q[1] + nz * left], [p[0] + nx * left, p[1] + nz * left]]
  }
  const half = width / 2
  const deck = rectangle(0, 1, -half, half)
  g.color(SG.PINNACLE_BRIDGE_WEB)
  walls(g, deck, bottom, () => top - 0.48)
  g.color(SG.PINNACLE_SOFFIT)
  cap(g, deck, bottom, false)
  g.color(SG.PINNACLE_DECK_EDGE)
  walls(g, deck, top - 0.48, () => top)
  cap(g, deck, top)

  for (const side of [-1, 1]) {
    const edge = side * (half - 0.31)
    const rail = rectangle(0, 1, edge - 0.17, edge + 0.17)
    g.color(SG.PINNACLE_RAIL)
    walls(g, rail, top, () => top + 0.83)
    cap(g, rail, top + 0.83)
  }
  const planter = rectangle(0.32, 0.61, half - 1.52, half - 0.45)
  g.color(SG.PINNACLE_PLANTING)
  walls(g, planter, top, () => top + 1.05)
  cap(g, planter, top + 1.05)
}

function towerSkin(g: Geo, flats: Geo, b: OsmBuilding) {
  for (const [side, a] of b.poly.entries()) {
    const end = b.poly[(side + 1) % b.poly.length]
    const length = dist(a, end)
    const dx = (end[0] - a[0]) / length
    const dz = (end[1] - a[1]) / length
    const bays = Math.round(length / 2.55)
    const width = length / bays
    const point = (bay: number, depth: number, y: number): [number, number, number] =>
      [a[0] + dx * bay * width - dz * depth, y, a[1] + dz * bay * width + dx * depth]
    const bottom = b.minHeight, top = b.height
    let depth = 0
    for (let bay = 0; bay < bays; bay++) {
      const next = bay > 0 && bay < bays - 1 && (bay + side) % 5 === 2 ? 0.52 : 0
      if (depth !== next) {
        flats.color(SG.PINNACLE_REVEAL)
        flats.quad(point(bay, depth, bottom), point(bay, next, bottom),
          point(bay, next, top), point(bay, depth, top), next > depth ? [dx, 0, dz] : [-dx, 0, -dz])
      }
      g.color(next ? SG.PINNACLE_RECESSED_PANEL : SG.TINT_BASE)
      const u = (bay + side * 2) / 8
      g.quad(point(bay, next, bottom), point(bay + 1, next, bottom),
        point(bay + 1, next, top), point(bay, next, top), [dz, 0, -dx],
        [[u, 0], [u + 1 / 8, 0], [u + 1 / 8, b.levels / 6], [u, b.levels / 6]])
      depth = next
    }
  }
  flats.color(SG.PINNACLE_ROOF)
  cap(flats, b.poly, b.height)
}

export function buildPinnacle(facades: Geo, flats: Geo) {
  const ends: [Pt, Pt][] = []
  const mapped = new Map(TP_OSM.buildings.filter(b => pinnacleParts.has(b.id)).map(b => [b.id, b]))
  for (const { tower, roof } of blocks) {
    const b = mapped.get(tower), crown = mapped.get(roof)
    if (!b || !crown) throw new Error('Missing mapped Pinnacle tower or roof')
    towerSkin(facades, flats, b)
    ends.push(stripEnds(crown.poly))

    const centre = at(crown.poly[0], crown.poly[2], 0.5)
    const core = crown.poly.map(p => at(centre, p, 0.68))
    towerSkin(facades, flats, { ...crown, poly: core, levels: 2 })
  }
  for (let i = 1; i < ends.length; i++) {
    const pairs = ends[i - 1].flatMap(a => ends[i].map(b => ({ a, b, length: dist(a, b) })))
    const { a, b } = pairs.reduce((best, pair) => pair.length < best.length ? pair : best)
    for (const deck of decks) skybridge(flats, a, b, deck)
  }
}

const facadeTextures = new Map<boolean, THREE.CanvasTexture>()

// Prefab panel patterns and staggered balconies in the east-facing photo.
export function pinnacleTexture(lit: boolean) {
  const existing = facadeTextures.get(lit)
  if (existing) return existing
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 384
  const ctx = c.getContext('2d')!
  ctx.fillStyle = lit ? SG.LIT_MASK_OFF : SG.PINNACLE_PIER
  ctx.fillRect(0, 0, c.width, c.height)
  for (let bay = 0; bay < 8; bay++) {
    const x = bay * 64
    const wide = bay === 1 || bay === 4 || bay === 6
    const left = x + (wide ? 9 : 22)
    const width = wide ? 48 : 31
    if (!lit) {
      ctx.fillStyle = wide ? SG.PINNACLE_WIDE_PANEL : SG.PINNACLE_NARROW_PANEL
      ctx.fillRect(left, 0, width, c.height)
    }
    for (let floor = 0; floor < 6; floor++) {
      const y = floor * 64
      const balcony = (bay * 2 + floor) % 5 < 2
      if (lit) {
        if ((bay * 7 + floor * 13) % 11 < 3) {
          ctx.fillStyle = (bay + floor) % 3 ? SG.PINNACLE_WINDOW_WARM : SG.PINNACLE_WINDOW_COOL
          ctx.fillRect(left + 4, y + 11, width - 8, balcony ? 24 : 33)
        }
        continue
      }
      ctx.fillStyle = SG.PINNACLE_WINDOW_FRAME
      ctx.fillRect(left + 1, y + 8, width - 2, 45)
      ctx.fillStyle = balcony ? SG.PINNACLE_BALCONY_SHADOW : SG.PINNACLE_GLASS
      ctx.fillRect(left + 4, y + 11, width - 8, 38)
      ctx.fillStyle = SG.PINNACLE_MULLION
      ctx.fillRect(left + width / 2 - 1, y + 11, 2, 32)
      ctx.fillStyle = balcony ? SG.PINNACLE_BALCONY_RAIL : SG.PINNACLE_WINDOW_SILL
      ctx.fillRect(left, y + (balcony ? 39 : 48), width, balcony ? 12 : 5)
      ctx.fillStyle = SG.PINNACLE_LEDGE
      ctx.fillRect(left, y + 53, width, 3)
    }
  }
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  facadeTextures.set(lit, texture)
  return texture
}
