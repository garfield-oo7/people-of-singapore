import * as THREE from 'three'
import { C } from '@/lib/palette'
import { Geo } from '../build'
import { SG } from '../palette'
import { ARC, GF, BBQ_CORNER, type Frontage } from './layout'
import { CHAMPION_BOLO_BUN, CRAIG_CORNER, TANJONG_PAGAR_90, TANJONG_PAGAR_94 } from './overrides'

// The upper bays and shop doors repeat along the photographed terraces. Paint each
// shutter colour once into the atlas, then share it across the street meshes.
const shutters: string[] = [
  C.WALL_WHITE,
  C.WALL_POWDER,
  C.RAIL_GREEN,
  C.WOOD,
  SG.OXBLOOD,
  C.KERB_BLACK,
  SG.SIGN_NAVY,
  SG.PERANAKAN_TEAL,
  C.GLASS,
  SG.SIGN_HERBAL_GREEN,
]
// Two additional upper-window cells have their own wall and panel finishes.
const championColumn = shutters.length
const openTimberColumn = championColumn + 1
const columns = [...shutters, SG.SIGN_HERBAL_GREEN, C.WOOD]
const cell = 192
export function terraceAtlas(night = false) {
  const canvas = document.createElement('canvas')
  canvas.width = columns.length * cell
  canvas.height = cell * 3
  const ctx = canvas.getContext('2d')!
  const rect = (x: number, y: number, w: number, h: number, colour: string) => {
    ctx.fillStyle = colour
    ctx.fillRect(x, y, w, h)
  }
  for (const [i, colour] of columns.entries()) {
    for (let row = 0; row < 3; row++) {
      ctx.save()
      ctx.translate(i * cell, row * cell)
      if (night) {
        rect(0, 0, cell, cell, SG.LIT_MASK_OFF)
        if (row === 2 && i === openTimberColumn) {
          rect(18, 45, 36, 72, SG.FACADE_SHOP_GLOW)
          rect(62, 45, 36, 72, SG.FACADE_SHOP_GLOW)
          rect(111, 38, 70, 106, SG.TOWER_WINDOW_WARM)
        } else if (row === 2) {
          rect(16, 61, 42, 88, SG.FACADE_SHOP_GLOW)
          rect(65, 61, 54, 104, SG.TOWER_WINDOW_WARM)
          rect(128, 61, 48, 88, SG.FACADE_SHOP_GLOW)
        } else if (row === 0) {
          ctx.fillStyle = SG.TOWER_WINDOW_WARM
          ctx.beginPath()
          ctx.ellipse(96, 48, 46, 35, 0, Math.PI, 2 * Math.PI)
          ctx.fill()
          for (let j = 1; j < 6; j++) {
            const a = (Math.PI * j) / 6
            ctx.strokeStyle = SG.LIT_MASK_OFF
            ctx.lineWidth = 3
            ctx.beginPath()
            ctx.moveTo(96, 48)
            ctx.lineTo(96 + 46 * Math.cos(a), 48 - 35 * Math.sin(a))
            ctx.stroke()
          }
        }
        ctx.restore()
        continue
      }
      rect(0, 0, cell, cell, SG.FACADE_SILL)
      if (row === 2 && i === openTimberColumn) {
        rect(8, 18, 178, 157, C.WOOD)
        for (const x of [18, 62]) {
          rect(x, 45, 36, 72, SG.PINNACLE_GLASS)
          rect(x + 17, 45, 2, 72, C.WOOD)
          rect(x, 80, 36, 2, C.WOOD)
        }
        rect(111, 38, 70, 106, SG.TOWER_GLASS)
      } else if (row === 2) {
        rect(5, 14, 182, 163, C.WOOD)
        rect(11, 22, 170, 137, SG.FACADE_WINDOW)
        rect(13, 25, 166, 27, colour)
        rect(16, 61, 42, 88, SG.TOWER_GLASS)
        rect(64, 61, 57, 107, i % 2 ? SG.FACADE_ARCADE : SG.FACADE_SHOP_GLOW)
        rect(128, 61, 48, 88, SG.TOWER_GLASS)
        rect(104, 106, 3, 18, C.STEEL)
        rect(0, 172, 192, 20, C.TERRACOTTA)
      } else {
        const arch = row === 0
        rect(38, 38, 116, 115, SG.FACADE_CORNICE)
        rect(43, 43, 106, 105, SG.FACADE_WINDOW)
        if (arch) {
          ctx.fillStyle = SG.FACADE_CORNICE
          ctx.beginPath()
          ctx.arc(96, 48, 55, Math.PI, 2 * Math.PI)
          ctx.fill()
          ctx.fillStyle = SG.FACADE_WINDOW
          ctx.beginPath()
          ctx.ellipse(96, 48, 47, 36, 0, Math.PI, 2 * Math.PI)
          ctx.fill()
          ctx.strokeStyle = SG.FACADE_PLASTER
          ctx.lineWidth = 3
          for (let a = 1; a < 6; a++) {
            const theta = (Math.PI * a) / 6
            ctx.beginPath()
            ctx.moveTo(96, 48)
            ctx.lineTo(96 + 46 * Math.cos(theta), 48 - 35 * Math.sin(theta))
            ctx.stroke()
          }
        }
        if (i === openTimberColumn) {
          rect(49, 45, 94, 104, SG.PINNACLE_GLASS)
          rect(94, 45, 4, 104, C.WOOD)
        }
        for (const x of i === openTimberColumn ? [25, 143] : [44, 104]) {
          const leaf = i === openTimberColumn ? 22 : 44
          rect(x, 52, leaf, 96, colour)
          rect(x + 5, 57, leaf - 10, 79, SG.FACADE_ARCADE)
          const slat = i === championColumn ? SG.FACADE_LOUVRE : colour
          for (let y = 57; y < 136; y += 7) rect(x + 5, y, leaf - 10, i === championColumn ? 3 : 5, slat)
          if (i === openTimberColumn) rect(x + 3, 111, leaf - 6, 33, C.WOOD)
          if (i === championColumn) rect(x + 5, 108, leaf - 10, 36, C.WALL_WHITE)
        }
        rect(36, 149, 120, 7, SG.FACADE_CORNICE)
        rect(30, 158, 132, 4, SG.FACADE_PLASTER)
      }
      ctx.restore()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  if (night) texture.channel = 1
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function terrace(f: Frontage, faces: Geo, stone: Geo) {
  const point = (u: number, y: number, out: number): [number, number, number] => [
    f.o[0] + f.ux[0] * u + f.out[0] * out,
    y,
    f.o[1] + f.ux[1] * u + f.out[1] * out,
  ]
  const normal: [number, number, number] = [f.out[0], 0, f.out[1]]
  const width = f.width
  const column = Math.max(0, shutters.indexOf(f.shutter))
  const upperColumn = f.b.id === CHAMPION_BOLO_BUN ? championColumn : f.b.id === TANJONG_PAGAR_94 ? openTimberColumn : column
  const face = (left: number, right: number, base: number, top: number, out: number, row: number) => {
    const tile = row === 2 && f.b.id !== TANJONG_PAGAR_94 ? column : upperColumn
    const u0 = (tile + 0.003) / columns.length, u1 = (tile + 0.997) / columns.length
    const v0 = (2 - row + 0.003) / 3,
      v1 = (3 - row - 0.003) / 3
    faces.quad(point(left, base, out), point(right, base, out), point(right, top, out), point(left, top, out), normal, [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ])
  }
  const strip = (left: number, right: number, y: number, h: number, inset: number, lip: number, colour: string) => {
    stone.color(colour)
    stone.quad(point(left, y, lip), point(right, y, lip), point(right, y + h, lip), point(left, y + h, lip), normal)
    stone.quad(point(left, y + h, inset), point(right, y + h, inset), point(right, y + h, lip), point(left, y + h, lip), [0, 1, 0])
  }
  const bays = Math.max(2, Math.round(width / 2.05))
  const storey = (f.eave - GF) / Math.max(1, f.b.levels - 1)
  const arched = f.b.id !== CRAIG_CORNER && f.b.id !== CHAMPION_BOLO_BUN && f.b.id !== TANJONG_PAGAR_94 &&
    (f.b.street === 'Duxton Road' || f.b.street === 'Tanjong Pagar Road' || f.b.levels > 2)
  faces.color(f.wall)
  const trim = f.b.id === TANJONG_PAGAR_90 ? C.WALL_MINT : f.trim
  if (f.b.id === TANJONG_PAGAR_94) face(0, width, 0.16, GF - 0.12, -ARC + 0.025, 2)
  for (let i = 0; i < bays; i++) {
    const a = (i * width) / bays,
      b = ((i + 1) * width) / bays
    if (f !== BBQ_CORNER && f.b.id !== TANJONG_PAGAR_94) face(a, b, 0.16, GF - 0.12, -ARC + 0.025, 2)
    for (let j = 1; j < f.b.levels; j++) face(a, b, GF + (j - 1) * storey, GF + j * storey, 0.025, arched ? 0 : 1)
  }
  for (let i = 1; i < f.b.levels; i++) strip(0, width, GF + (i - 1) * storey - 0.1, 0.18, 0, 0.19, trim)
  strip(0, width, f.eave - 0.32, 0.32, -0.02, 0.35, trim)
  strip(0, width, 0.153, 0.012, -ARC, 0.02, C.TERRACOTTA)
  for (const u of [0.25, width - 0.25]) {
    strip(u - 0.24, u + 0.24, 0.16, GF - 0.16, -0.48, 0.01, f.trim)
    for (const side of [-0.24, 0.24]) {
      const x = u + side
      stone.quad(point(x, 0.16, 0.01), point(x, 0.16, -0.48), point(x, GF, -0.48), point(x, GF, 0.01), [
        f.ux[0] * Math.sign(side),
        0,
        f.ux[1] * Math.sign(side),
      ])
    }
    strip(u - 0.15, u + 0.15, GF, Math.max(0.15, f.eave - GF), 0, 0.14, trim)
    strip(u - 0.32, u + 0.32, GF - 0.43, 0.17, -0.5, 0.12, trim)
  }
  if (f.b.id === 172815268) {
    for (let i = 0; i < bays; i++) {
      const left = (i * width) / bays + 0.08,
        right = ((i + 1) * width) / bays - 0.08
      stone.color(C.SIGN_RED)
      stone.quad(point(left, GF + 0.2, 0), point(right, GF + 0.2, 0), point(right, GF - 0.45, 1.15), point(left, GF - 0.45, 1.15), [0, 1, 0])
      strip(left, right, GF - 0.57, 0.12, 1.1, 1.15, C.SIGN_RED)
    }
  }
  if (f.b.street === 'Duxton Road' || (f.b.street === 'Tras Street' && f.seed % 4 !== 0)) {
    stone.color(C.RAIL_GREEN)
    stone.quad(point(0, GF + 0.25, 0), point(width, GF + 0.25, 0), point(width, GF - 0.1, 0.86), point(0, GF - 0.1, 0.86), [0, 1, 0])
    strip(0, width, GF - 0.22, 0.12, 0.83, 0.86, C.RAIL_GREEN)
  }
}
