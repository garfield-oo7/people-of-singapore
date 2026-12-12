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

it('keeps street sign ends clear of the carriageway and kerb', () => {
  for (const { paths, signs } of [jooChiat, tiongBahru]) {
    for (const { name, x, z, yaw } of signs) {
      for (const end of [-streetSign.width / 2, streetSign.width / 2]) {
        const a = x + Math.cos(yaw) * end
        const b = z - Math.sin(yaw) * end
        expect.soft(paths.some(road => !road.foot && onStreet(a, b, road, 0.28)), name).toBe(false)
      }
    }
  }
})
