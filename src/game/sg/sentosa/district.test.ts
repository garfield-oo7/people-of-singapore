import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { buildStructures } from './structures'
import { expect, it, vi } from 'vitest'
import { active, getDistrict } from '../../districts/active'
import { approach, findPath } from '../../nav'
import { constrainFollowCamera, resolveCircle } from '../../player/collision'
import { arrival, beachShop, deckLength, destinations, ground, halfDeck, island, isWater, portal, sandY, shore, spawn, surface, towers } from './layout'
import './index'

vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))

it('links arrivals and every beach and island destination by dry footpaths', () => {
  active.def = getDistrict('sentosa')
  for (const { x, z } of [spawn, arrival, portal, ...destinations]) {
    expect(approach('sentosa', x, z), 'approach ' + x + ',' + z).toEqual([x, z])
    const route = findPath(arrival.x, arrival.z, x, z)
    const [tx, tz] = route?.at(-1) ?? [Infinity, Infinity]
    expect(Math.hypot(tx - x, tz - z)).toBeLessThan(0.55)
    let [a, b] = [arrival.x, arrival.z]
    for (const [u, v] of route!) {
      for (let j = 0; j <= 100; j++) expect(isWater(a + ((u - a) * j) / 100, b + ((v - b) * j) / 100)).toBe(false)
      a = u
      b = v
    }
  }
})

it('approaches 7-Eleven across open sand and stops at the shopfront', () => {
  active.def = getDistrict('sentosa')
  const shop = destinations.find(place => place.name === '7-Eleven')!
  const face = beachShop.z + beachShop.d / 2
  expect(shop.z).toBeGreaterThan(face)
  for (let z = shop.z; z >= face + 1; z -= 0.5) {
    expect(surface(shop.x, z)).toBe('sand')
    expect(approach('sentosa', shop.x, z)).toEqual([shop.x, z])
  }
  expect(approach('sentosa', shop.x, face - 1)).not.toEqual([shop.x, face - 1])
})

it('walks the full bridge without a step up, keeps the rails solid and rejects water', () => {
  active.def = getDistrict('sentosa')
  const pos = new Vector3(0, sandY, spawn.z)
  for (let z = spawn.z; z < 115; z += 0.2) {
    const height = ground(0, z)
    expect(Math.abs(height - pos.y)).toBeLessThan(0.05)
    pos.set(0, height, z)
    resolveCircle(pos, 0.38)
    expect([pos.x, pos.z]).toEqual([0, z])
    if (z > 20 && z < 80) {
      const side = new Vector3(halfDeck - 0.2, height, z)
      resolveCircle(side, 0.38)
      expect(side.x).toBeLessThan(halfDeck - 0.3)
    }
  }
  expect(ground(0, deckLength)).toBe(sandY)
  for (const [x, z] of [
    [-13, 32],
    [22, 49],
    [80, 60],
    [37, 125],
  ]) {
    expect(approach('sentosa', x, z)).toBeNull()
    expect(isWater(x, z)).toBe(true)
  }
  for (const { x, z } of towers) expect(approach('sentosa', x, z)).not.toEqual([x, z])
})

it('keeps walkers out of the lagoon along steep shoreline bends', () => {
  active.def = getDistrict('sentosa')
  const barriers = active.def.colliders.filter(b => b.movementOnly)
  // Sample on the wet side of each edge, including the small western inlet.
  for (const ring of [shore, [...island, island[0]]]) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = ring[i - 1],
        [c, d] = ring[i]
      const steps = Math.ceil(Math.hypot(c - a, d - b) * 4)
      for (let j = 0; j < steps; j++) {
        const x = a + ((c - a) * j) / steps
        if (Math.abs(x) > 103) continue
        for (const offset of [-0.25, 0.25]) {
          const z = b + ((d - b) * j) / steps + offset
          if (!isWater(x, z)) continue
          const covered = barriers.some(({ min, max }) => {
            const dx = Math.max(min[0]-x, x-max[0], 0)
            const dz = Math.max(min[2]-z, z-max[2], 0)
            return dx*dx + dz*dz < 0.38**2
          })
          expect(covered, `shoreline at ${x}, ${z}`).toBe(true)
        }
      }
    }
  }
})

it('shows solid lower and upper tower roofs when looking up from the bridge', () => {
  const mesh = new Mesh(buildStructures(), new MeshBasicMaterial())
  for (const { x, z } of towers) {
    for (const dx of [0.8, 3.2]) {
      const hits = new Raycaster(new Vector3(x + dx, 10.3, z + 0.3), new Vector3(0, 1, 0)).intersectObject(mesh)
      expect(hits.some(h => h.face!.normal.y < -0.7)).toBe(true)
    }
  }
})

it('keeps the follow camera on the deck side of the opposite hanger', () => {
  active.def = getDistrict('sentosa')
  const camera = new Vector3(-2.58, 3.93, 48.02)
  constrainFollowCamera(new Vector3(1.1, ground(1.1, 48) + 1.5, 48), camera, new Vector3())
  expect(camera.x).toBeGreaterThan(-1.44)
  expect(camera.x).toBeLessThan(0)
})
