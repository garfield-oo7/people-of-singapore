import * as THREE from 'three'
import { C } from '@/lib/palette'
import { cap, clipRing, Geo, walls } from '../build'
import { SG } from '../palette'
import type { OsmBuilding, Pt } from '../osm'
import { ARC, behind, GF, type Frontage, VOID_H } from './layout'

const panels = ['lobby', 'casement', 'brick', 'market', 'housing', 'glass', 'awning', 'duxton'] as const
type Panel = (typeof panels)[number]
const S = 192

/** One repeatable bay per row. The colour mask and glazing are painted from scratch. */
export function blockAtlas(night = false) {
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S * panels.length
  const ctx = canvas.getContext('2d')!
  const fill = (colour: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = colour
    ctx.fillRect(x, y, w, h)
  }
  for (const [i, panel] of panels.entries()) {
    ctx.save()
    ctx.translate(0, i * S)
    if (panel === 'duxton') {
      // The fascia occupies the top quarter. The remainder maps onto the closed doorway.
      fill(night ? SG.LIT_MASK_OFF : C.KERB_BLACK, 0, 0, S, S)
      if (!night) {
        fill(C.GRILLE, 0, 0, S, 48)
        for (const x of [2, 22, 152, 172]) fill(C.CONCRETE_AGED, x, 5, 17, 38)
        fill(C.INTERIOR, 47, 64, 98, 126)
        for (const x of [52, 99]) {
          fill(C.TRUNK, x, 72, 41, 110)
          fill(SG.ONE_RAFFLES_ENTRY_GLASS, x + 3, 79, 35, 90)
          fill(C.CONCRETE_AGED, x + 3, 85, 35, 2)
          fill(C.TRUNK, x + 3, 145, 35, 2)
        }
        for (const x of [91, 99]) fill(C.GROUND_BOUNCE, x, 102, 2, 66)
      }
      ctx.fillStyle = night ? C.TRUNK : C.WALL_WHITE
      ctx.font = '30px Georgia, serif'
      ctx.textAlign = 'center'
      ctx.fillText('Duxton Reserve', S / 2, 34, 84)
    } else if (night) {
      fill(SG.LIT_MASK_OFF, 0, 0, S, S)
      if (panel === 'housing') {
        for (const x of [20, 101]) {
          fill(SG.TOWER_WINDOW_WARM, x, 25, 16, 67)
          fill(SG.TOWER_WINDOW_COOL, x + 21, 25, 12, 67)
        }
      } else if (panel === 'casement' || panel === 'brick') {
        for (const x of [25, 64, 100]) fill(SG.FACADE_SHOP_GLOW, x, 48, 16, 78)
      } else if (panel === 'lobby' || panel === 'awning') {
        fill(SG.TOWER_WINDOW_WARM, 23, 81, 36, 72)
        fill(SG.FACADE_SHOP_GLOW, 81, 81, 36, 72)
      } else if (panel === 'market') fill(SG.TOWER_WINDOW_WARM, 15, 40, 164, 4)
    } else if (panel === 'brick') {
      fill(C.TERRACOTTA, 0, 0, S, S)
      for (let y = 0; y < S; y += 9) {
        fill(C.CONCRETE_AGED, 0, y, S, 1)
        for (let x = y % 18 ? -8 : 0; x < S; x += 17) fill(C.CONCRETE_AGED, x, y, 1, 9)
      }
      fill(C.KERB_BLACK, 22, 42, 121, 95)
      for (let x = 26; x < 141; x += 19) for (let y = 47; y < 134; y += 21) fill(SG.TOWER_GLASS, x, y, 16, 18)
      fill(C.CONCRETE_AGED, 0, 141, S, 43)
      fill(C.KERB_BLACK, 0, 181, S, 11)
      fill(C.KERB_BLACK, 45, 158, 52, 8)
    } else if (panel === 'housing') {
      fill(C.WALL_WHITE, 0, 0, S, S)
      fill(C.CONCRETE_AGED, 9, 14, 174, 138)
      fill(SG.FACADE_WINDOW, 16, 20, 162, 101)
      for (const x of [20, 60, 101, 141]) {
        fill(SG.TOWER_GLASS, x, 24, 34, 69)
        fill(SG.TOWER_GLASS_GLINT, x, 27, 29, 4)
        fill(C.WALL_WHITE, x + 18, 24, 3, 68)
      }
      fill(SG.HDB_OLIVE, 8, 111, 176, 55)
      fill(C.WALL_WHITE, 7, 106, 178, 6)
      for (let x = 17; x < 186; x += 18) fill(C.CONCRETE_WARM, x, 96, 2, 15)
      fill(C.RAIL_GREEN, 11, 94, 172, 3)
      fill(C.CONCRETE_WARM, 0, 169, S, 12)
    } else if (panel === 'market') {
      fill(C.WALL_BUTTER, 0, 0, S, S)
      fill(SG.FACADE_ARCADE, 11, 34, 170, 109)
      for (let x = 18; x < 177; x += 23) fill(C.CONCRETE_WARM, x, 39, 3, 95)
      fill(C.TERRACOTTA, 9, 115, 174, 48)
      fill(C.WALL_BUTTER, 6, 108, 180, 8)
      fill(C.CONCRETE_AGED, 0, 166, S, 9)
    } else if (panel === 'glass') {
      fill(SG.ORCHID_PODIUM, 0, 0, S, S)
      fill(SG.PERANAKAN_TEAL, 3, 4, 91, 89)
      fill(SG.SIGN_NAVY, 98, 4, 90, 89)
      fill(SG.TOWER_GLASS, 3, 99, 91, 89)
      fill(C.GLASS, 98, 99, 90, 89)
      fill(C.WALL_WHITE, 0, 0, 3, S)
      fill(C.WALL_WHITE, 0, 94, S, 3)
      fill(C.WALL_WHITE, 96, 0, 2, S)
    } else if (panel === 'casement') {
      fill(C.WALL_WHITE, 0, 0, S, S)
      fill(C.CONCRETE_WARM, 14, 36, 164, 114)
      fill(SG.FACADE_WINDOW, 18, 40, 156, 102)
      for (let x = 23; x < 171; x += 38) fill(SG.TOWER_GLASS, x, 44, 33, 90)
      fill(C.CONCRETE_AGED, 8, 151, 176, 6)
    } else {
      fill(C.WALL_WHITE, 0, 0, S, S)
      fill(SG.FACADE_ARCADE, 13, 27, 166, 146)
      fill(panel === 'awning' ? SG.SIGN_NAVY : SG.TOWER_GLASS, 16, 29, 160, 37)
      for (let x = 20; x < 160; x += 58) fill(SG.TOWER_GLASS, x, 77, 43, 79)
      fill(C.STEEL, 91, 120, 3, 27)
      fill(C.CONCRETE_WARM, 0, 173, S, 19)
    }
    ctx.restore()
  }
  const tex = new THREE.CanvasTexture(canvas)
  if (night) tex.channel = 1
  tex.wrapS = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function band(faces: Geo, ring: Pt[], lo: number, hi: number, panel: Panel, bay: number) {
  const row = panels.length - 1 - panels.indexOf(panel)
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    const u = Math.max(1, Math.round(Math.hypot(dx, dz) / bay))
    const v = (row + 0.003) / panels.length,
      w = (row + 0.997) / panels.length
    faces.quad(
      [a[0], lo, a[1]],
      [b[0], lo, b[1]],
      [b[0], hi, b[1]],
      [a[0], hi, a[1]],
      [dz, 0, -dx],
      [
        [0, v],
        [u, v],
        [u, w],
        [0, w],
      ],
    )
  }
}
function scaled(ring: Pt[], sx: number, sz = sx): Pt[] {
  const x = ring.reduce((s, p) => s + p[0], 0) / ring.length,
    z = ring.reduce((s, p) => s + p[1], 0) / ring.length
  return ring.map((p) => [x + (p[0] - x) * sx, z + (p[1] - z) * sz])
}

export function towerEntrances(b: OsmBuilding, faces: Geo) {
  band(faces, scaled(b.poly, 1.002), 0, 4, 'lobby', 4.4)
}

// One bay at the surveyed public approach to 83 Duxton Road.
function duxtonEntrance(faces: Geo, stone: Geo, ring: Pt[]) {
  const [a, b] = ring
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const length = Math.hypot(dx, dz)
  const ux = dx / length, uz = dz / length
  const along = (-38.4 - a[0]) * ux + (-138.7 - a[1]) * uz
  const pt = (x: number, depth: number): Pt => [
    a[0] + ux * (along - x) + uz * depth,
    a[1] + uz * (along - x) - ux * depth,
  ]
  const face = (depth: number, low: number, high: number, top: number, bottom: number) => {
    const [lx, lz] = pt(-2.15, depth), [rx, rz] = pt(2.15, depth)
    const row = panels.length - 1 - panels.indexOf('duxton')
    const v = (y: number) => (row + 1 - y / S) / panels.length
    faces.quad([lx, low, lz], [rx, low, rz], [rx, high, rz], [lx, high, lz], [uz, 0, -ux],
      [[0.002, v(bottom)], [0.998, v(bottom)], [0.998, v(top)], [0.002, v(top)]])
  }
  const slab = (left: number, right: number, depth: number, low: number, high: number, colour: string) => {
    const outline = [pt(left, 0), pt(right, 0), pt(right, depth), pt(left, depth)]
    stone.color(colour)
    walls(stone, outline, low, () => high)
    cap(stone, outline, high, true)
    if (low > 1) cap(stone, outline, low, false)
  }
  face(0.035, 0.17, 2.85, 49, 191)
  slab(-2.15, 2.15, 0.78, 0.15, 0.17, C.TERRACOTTA)
  slab(-2.15, -1.9, 0.4, 0.17, 2.85, C.KERB_BLACK)
  slab(1.9, 2.15, 0.4, 0.17, 2.85, C.KERB_BLACK)
  slab(-2.15, 2.15, 1.05, 2.85, 3.25, C.GRILLE)
  face(1.06, 2.85, 3.25, 1, 47)
}

export function streetBlock(b: OsmBuilding, height: number, faces: Geo, stone: Geo, front?: Frontage) {
  const housing = b.id === 171979324 || b.id === 171979328
  const market = b.id === 171975666,
    orchid = b.id === 463865741,
    brick = b.id === 172815271
  const ring = b.poly
  const floor = housing ? VOID_H : b.minHeight
  const upper = market ? 11.6 : height
  const levels = housing ? 26 : orchid ? 1 : Math.max(1, b.levels)
  for (let n = 0; n < levels; n++) {
    const lo = floor + ((upper - floor) * n) / levels,
      hi = floor + ((upper - floor) * (n + 1)) / levels
    const style = housing
      ? 'housing'
      : orchid
        ? 'glass'
        : market && n
          ? 'market'
          : brick && n
            ? 'brick'
            : n
              ? 'casement'
              : b.id === 172815257
                ? 'awning'
                : 'lobby'
    const groundRing = brick && !n && front ? clipRing(ring, (p) => behind(front, ...p) - ARC) : ring
    const base = brick ? (n ? GF + ((height - GF) * (n - 1)) / (levels - 1) : 0) : lo
    const top = brick ? GF + ((height - GF) * n) / (levels - 1) : hi
    for (const r of [groundRing, ...(b.holes ?? [])]) band(faces, r, base, top, style, housing ? 3.7 : 4.1)
    if (brick && !n && front) {
      cap(
        stone,
        clipRing(ring, (p) => ARC - behind(front, ...p)),
        GF,
        false,
      )
      for (const u of [0.25, front.width - 0.25]) {
        const x = front.o[0] + front.ux[0] * u,
          z = front.o[1] + front.ux[1] * u
        walls(
          stone,
          [
            [x - 0.25, z - 0.25],
            [x + 0.25, z - 0.25],
            [x + 0.25, z + 0.25],
            [x - 0.25, z + 0.25],
          ],
          0,
          () => GF,
        )
      }
    }
  }
  if (b.id === 172814074) duxtonEntrance(faces, stone, ring)
  stone.color(C.CONCRETE_AGED)
  cap(stone, ring, upper, true, undefined, b.holes)
  if (b.id === 171979328) band(faces, ring, 0, VOID_H, 'lobby', 4.1)
  if (floor > 0) cap(stone, ring, floor, false, undefined, b.holes)
  if (housing) {
    // Recessed service stack between the paired stacks of flats. Its pale returns
    // and continuous grey vertical run distinguish the point blocks from offices.
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        len = Math.hypot(dx, dz)
      const pier = (u: number, w: number, lip: number, h: number, col: string) => {
        const p = (v: number, l: number): Pt => [a[0] + v * dx + (l * dz) / len, a[1] + v * dz - (l * dx) / len]
        stone.color(col)
        const r = [p(u - w, 0), p(u + w, 0), p(u + w, lip), p(u - w, lip)].reverse()
        walls(stone, r, floor, () => h)
        cap(stone, r, h)
      }
      pier(0.5, 0.071, 0.04, height, SG.FACADE_WINDOW)
      for (const u of [0.02, 0.42, 0.58, 0.98]) pier(u, 0.012, 0.26, height + 0.4, C.WALL_WHITE)
    }
    const frame = scaled(ring, 0.55)
    stone.color(C.CONCRETE_WARM)
    for (const [x, z] of frame)
      walls(
        stone,
        [
          [x - 0.2, z - 0.2],
          [x + 0.2, z - 0.2],
          [x + 0.2, z + 0.2],
          [x - 0.2, z + 0.2],
        ],
        height,
        () => height + 2.3,
      )
    walls(stone, frame, height + 1.95, () => height + 2.3)
  } else if (market) {
    const raised = scaled(ring, 0.7, 0.53),
      ridge = scaled(ring, 0.63, 0.16)
    stone.color(C.TERRACOTTA)
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length
      const roof = (low: Pt[], high: Pt[], y: number, h: number) =>
        stone.quad([low[i][0], y, low[i][1]], [low[j][0], y, low[j][1]], [high[j][0], h, high[j][1]], [high[i][0], h, high[i][1]], [0, 1, 0])
      roof(ring, raised, upper, 14)
      roof(raised, ridge, 16.1, height)
    }
    cap(stone, ridge, height)
    stone.color(C.WALL_BUTTER)
    walls(stone, raised, 14, () => 16.1)
  } else if (b.id === 172815257 || brick) {
    const eave = scaled(ring, 1.035)
    stone.color(brick ? C.KERB_BLACK : SG.SIGN_NAVY)
    cap(stone, eave, 3.4, true, undefined, [scaled(ring, 0.98)])
    walls(stone, eave, 3.1, () => 3.4)
  }
}
