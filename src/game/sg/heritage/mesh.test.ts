import { expect, it } from 'vitest'
import { Geo } from '../build'
import * as jooChiat from '../joochiat/layout'
import { terraces } from '../joochiat/terraces'
import { estate } from '../tiongbahru/blocks'
import * as tiongBahru from '../tiongbahru/layout'
import { onStreet, streetSign } from './layout'
import { roadPaint } from './mesh'

it.each([
  { name: 'Joo Chiat', build: terraces },
  { name: 'Tiong Bahru', build: estate },
])('builds finite day and night geometry for $name', ({ build }) => {
  const batch = { solid: new Geo(), windows: new Geo() }
  build(batch)
  let triangles = 0
  for (const layer of [batch.solid, batch.windows]) {
    const geometry = layer.build()
    const count = geometry.getAttribute('position').count
    expect(geometry.boundingSphere?.radius).toBeGreaterThan(0)
    expect(geometry.getAttribute('normal').count).toBe(count)
    expect(geometry.getAttribute('color').count).toBe(count)
    expect(geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true)
    triangles += count / 3
    geometry.dispose()
  }
  expect(triangles).toBeLessThan(35000)
})

it('leaves no yellow stubs between the Seng Poh crossing and the lane junction', () => {
  const road = tiongBahru.paths[0]
  for (const offset of [0.2, 0.38]) {
    const g = new Geo()
    roadPaint(g, tiongBahru, road, road.pts, road.width / 2 - offset)
    const z = g.pos.filter((_, i) => i % 3 === 2)
    expect(z.some(v => v > -6.95 && v < -0.05)).toBe(false)
    expect(z.some(v => v <= -7 && v >= -8)).toBe(true)
  }
})

it('keeps street sign ends clear of buildings, the carriageway and kerb', () => {
  for (const { paths, signs, buildings } of [jooChiat, tiongBahru]) {
    for (const { name, x, z, yaw } of signs) {
      for (const end of [-streetSign.width / 2, streetSign.width / 2]) {
        const a = x + Math.cos(yaw) * end
        const b = z - Math.sin(yaw) * end
        expect.soft(buildings.some(p => a >= p.x0 && a <= p.x1 && b >= p.z0 && b <= p.z1), name).toBe(false)
        expect.soft(paths.some(road => !road.foot && onStreet(a, b, road, 0.28)), name).toBe(false)
      }
    }
  }
})

it('shows the full Seng Poh Lane plate beneath the shop fascia on both approaches', () => {
  const sign = tiongBahru.signs.find(s => s.name === 'Seng Poh Lane')!
  // The 60 cm shop sign is centred at 3.03 m with a 6 cm frame on each edge.
  expect((sign.y ?? streetSign.y) + streetSign.height / 2).toBeLessThan(3.03 - 0.3 - 0.06)
  // East-facing camera positions from the 960 × 600 street and junction walks.
  for (const [x, z] of [[6.1, -3.85], [7.1, 0.05]]) {
    const halfView = (sign.x - x) * Math.tan(28 * Math.PI / 180) * (960 / 600)
    expect(Math.abs(sign.z - z) + streetSign.width / 2).toBeLessThan(halfView)
  }
})

it('keeps both Koon Seng Road front gates on the parcel line with the houses behind them', () => {
  const batch = { solid: new Geo(), windows: new Geo() }
  terraces(batch)
  for (const b of jooChiat.buildings.filter(b => b.kind === 'peranakan')) {
    const direction = Math.sign(Math.sin(b.yaw))
    const kerb = direction > 0 ? b.x1 : b.x0
    const offsets: number[] = []
    for (let i = 0; i < batch.solid.pos.length; i += 3) {
      const [x, y, z] = batch.solid.pos.slice(i, i + 3)
      if (y > 1.8 || z <= b.z0 || z >= b.z1 || Math.abs(x - kerb) > 2) continue
      offsets.push((x - kerb) * direction)
    }
    expect(Math.max(...offsets)).toBeCloseTo(0, 1)
    expect(Math.min(...offsets)).toBeLessThan(-1.5)
  }
})
