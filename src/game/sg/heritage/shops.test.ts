import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { active, getDistrict } from '../../districts/active'
import { approach, findPath } from '../../nav'
import { touches } from '../../sit/places'
import { Geo } from '../build'
import { terraces as jooChiatRows } from '../joochiat/terraces'
import { buildTerrace } from '../kampongglam/streets'
import { placesOf } from '../places'
import { estate } from '../tiongbahru/blocks'
import * as joochiat from '../joochiat/layout'
import * as kampongglam from '../kampongglam/layout'
import * as tiongbahru from '../tiongbahru/layout'
import '../joochiat'
import '../kampongglam'
import '../tiongbahru'

vi.mock('@/lib/palette', () => import('../../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))

const layouts = { joochiat, kampongglam, tiongbahru }
describe.each(['joochiat', 'kampongglam', 'tiongbahru'] as const)('%s storefronts', (id) => {
  const district = getDistrict(id)
  const { shops, destinations } = layouts[id]

  it('puts each business on a distinct bay with its own map destination', () => {
    expect(new Set(destinations.map(d => d.key)).size).toBe(destinations.length)
    expect(new Set(shops.map(({ front }) => [front.x, front.z].join(','))).size).toBe(shops.length)
    for (const { stop } of shops) expect(destinations).toContainEqual(stop)
  })

  it.each(shops)('walks to $stop.name on paving facing the shop', ({ front, stop }) => {
    active.def = district
    const place = placesOf(id).find(p => p.id === 'hand:' + stop.key)!
    expect(place.name).toBe(stop.name)
    expect(place.kind).toBe(stop.kind)
    expect(place.featured).toBeUndefined()
    expect(place.arrivalLookAt).toEqual(stop.arrivalLookAt)
    const { x, z } = place
    expect(district.surface(x, z)).toBe('pavers')
    expect(approach(id, x, z)).toEqual([x, z])
    const last = findPath(district.arrival.x, district.arrival.z, x, z)?.at(-1)
    expect(last).toBeDefined()
    expect(Math.hypot(last![0] - x, last![1] - z)).toBeLessThan(0.55)
    expect(stop.arrivalLookAt).toEqual({ x: front.x, z: front.z })
    expect((x - front.x) * Math.sin(front.yaw) + (z - front.z) * Math.cos(front.yaw)).toBeGreaterThan(front.awning)
    expect(touches(district.colliders, front.x, front.z)).toBe(true)
    expect(touches(district.colliders, x, z)).toBe(false)
  })
})

it('mounts each board on the rendered awning, clear of murals and blank walls', () => {
  const material = new MeshBasicMaterial()
  for (const id of ['joochiat', 'kampongglam', 'tiongbahru'] as const) {
    const batch = { solid: new Geo(), windows: new Geo() }
    if (id === 'joochiat') jooChiatRows(batch)
    if (id === 'tiongbahru') estate(batch)
    const geometry = id === 'kampongglam'
      ? kampongglam.terraces.map(buildTerrace).map(({ masonry, glass }) => {
          glass.dispose()
          return masonry
        })
      : [batch.solid.build()]
    const walls = geometry.map(g => new Mesh(g, material))
    for (const { front, stop } of layouts[id].shops) {
      const { x, z, yaw, awning } = front
      const inward = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
      const origin = new Vector3(x, 2.95, z).addScaledVector(inward, -awning - 0.2)
      const hit = new Raycaster(origin, inward).intersectObjects(walls)[0]
      expect(Math.abs(hit.distance - 0.2), stop.name).toBeLessThan(0.05)
    }
    for (const g of geometry) g.dispose()
  }
  material.dispose()
})
