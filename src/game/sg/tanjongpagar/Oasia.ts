import * as THREE from 'three'
import { C } from '@/lib/palette'
import { cap, Geo, walls } from '../build'
import type { OsmBuilding, Pt } from '../osm'
import { SG } from '../palette'

const gardens = [47, 88, 128, 161]
const top = 193
const size = 1024

// Two strips share the same elevations. The wide elevation opens into the sky
// gardens; the narrow returns carry uninterrupted columns of climbing plants.
export function trellisTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const py = (height: number) => size * (1 - height / top)
  let seed = 817
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  for (let side = 0; side < 2; side++) {
    const w = size / 2
    const left = side * w
    const wide = side === 0
    ctx.save()
    ctx.beginPath()
    ctx.rect(left, 0, w, size)
    ctx.clip()
    const bays = wide ? 9 : 4
    ctx.fillStyle = SG.OASIA_SCREEN
    for (let i = 0; i <= bays; i++) ctx.fillRect(left + (i * w) / bays - 4, 0, 8, size)
    for (let y = 0; y < top; y += 3.6) ctx.fillRect(left, py(y), w, 3)
    // The screen is partly visible through the flecks of foliage near the corners.
    for (let i = 0; i < 43000; i++) {
      const u = rand(),
        h = rand() * top
      const growth = (wide ? 2.3 * Math.abs(u - 0.5) - 0.59 : 0.78) + 0.24 * Math.sin(h / 15 + u * 6) + 0.17 * Math.cos(h / 8 - u * 13)
      if (rand() > growth) continue
      const r = rand()
      ctx.fillStyle = r < 0.53 ? C.LEAF_DEEP : r < 0.91 ? C.LEAF_MID : SG.HDB_OLIVE
      ctx.fillRect(left + u * w, py(h), 2 + rand() * 10, 2 + rand() * 6)
    }
    if (wide) {
      for (const h of gardens.slice(0, 3)) {
        ctx.clearRect(left + w * 0.09, py(h + 16), w * 0.82, (16 * size) / top)
        ctx.fillStyle = C.LEAF_DEEP
        ctx.fillRect(left + w * 0.09, py(h + 1.6), w * 0.82, (1.5 * size) / top)
      }
      // The four red screens rise into arches above the last sky terrace.
      ctx.beginPath()
      ctx.moveTo(left + w * 0.08, py(161))
      ctx.bezierCurveTo(left + w * 0.08, py(182), left + w * 0.32, py(192), left + w * 0.5, py(192))
      ctx.bezierCurveTo(left + w * 0.68, py(192), left + w * 0.92, py(182), left + w * 0.92, py(161))
      ctx.closePath()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fill()
    }
    ctx.restore()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

export function plantedTower(b: OsmBuilding, skin: Geo, stone: Geo) {
  const cx = b.poly.reduce((a, p) => a + p[0], 0) / b.poly.length
  const cz = b.poly.reduce((a, p) => a + p[1], 0) / b.poly.length
  const ring = (k: number): Pt[] => b.poly.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k])
  stone.color(SG.FACADE_WINDOW)
  walls(stone, ring(0.32), 0, () => 161)
  let base = 0
  for (const floor of gardens) {
    const core = ring(0.85)
    stone.color(SG.FACADE_WINDOW)
    walls(stone, core, base, () => floor)
    stone.color(C.LEAF_DEEP)
    cap(stone, b.poly, floor)
    stone.color(C.CONCRETE_AGED)
    cap(stone, b.poly, floor - 0.75, false)
    if (base) cap(stone, core, base, false)
    base = floor + 16
  }
  for (let i = 0; i < b.poly.length; i++) {
    const a = b.poly[i],
      q = b.poly[(i + 1) % b.poly.length],
      dx = q[0] - a[0],
      dz = q[1] - a[1]
    const wide = Math.hypot(dx, dz) > 14
    const point = (p: Pt, y: number): [number, number, number] => {
      const k = 1 - 0.47 * Math.max(0, (y - 161) / (top - 161)) ** 1.7
      return [cx + (p[0] - cx) * k, y, cz + (p[1] - cz) * k]
    }
    let lo = 0
    const u = wide ? 0.001 : 0.501
    for (const hi of [161, 170, 179, 186, 190, top]) {
      skin.quad(
        point(a, lo),
        point(q, lo),
        point(q, hi),
        point(a, hi),
        [dz, 0, -dx],
        [
          [u, lo / top],
          [u + 0.498, lo / top],
          [u + 0.498, hi / top],
          [u, hi / top],
        ],
      )
      lo = hi
    }
  }
}
