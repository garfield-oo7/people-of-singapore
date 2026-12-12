import { Color, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { active, getDistrict } from '../../districts/active'
import { approach, findPath } from '../../nav'
import { resolveCircle } from '../../player/collision'
import { arrival, destinations, paths, portal, spawn, surface, terraces } from './layout'
import { buildPaving, buildTerrace } from './streets'
import { paint } from './palette'
import './index'

it('routes arrivals to each landmark and portal, crossing the Haji Lane passage', () => {
  active.def = getDistrict('kampongglam')
  for (const { x, z } of [spawn, portal, ...destinations]) {
    expect(approach('kampongglam', x, z)).toEqual([x, z])
    const route = findPath(arrival.x, arrival.z, x, z)
    const [u, v] = route?.at(-1) ?? [Infinity, Infinity]
    expect(Math.hypot(x - u, z - v)).toBeLessThan(0.55)
    if (x < -100) expect(route?.some(([a, b]) => a < -85 && b >= 100 && b <= 110)).toBe(true)
  }
})

it('keeps the centre lines clear and all shophouse fronts solid', () => {
  active.def = getDistrict('kampongglam')
  for (const { pts } of paths) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        [c, d] = pts[i]
      for (let j = 0; j < 200; j++) {
        const x = a + ((c - a) * j) / 200,
          z = b + ((d - b) * j) / 200
        const pos = new Vector3(x, 0, z)
        resolveCircle(pos, 0.38)
        expect([pos.x, pos.z]).toEqual([x, z])
      }
    }
  }
  const pos = new Vector3(7.9, 0, 40)
  resolveCircle(pos, 0.38)
  expect(pos.x).toBeLessThan(7.65)
  expect(surface(0, 40)).toBe('pavers')
  expect(surface(-66.5, 48)).toBe('asphalt')
})

it('shows uninterrupted asphalt where Baghdad Street meets Bussorah and Arab Streets', () => {
  const mesh = new Mesh(buildPaving(), new MeshBasicMaterial())
  const ray = new Raycaster()
  const visible = (x: number, z: number) => {
    ray.set(new Vector3(x, 1, z), new Vector3(0, -1, 0))
    const hit = ray.intersectObject(mesh)[0]
    return new Color().fromBufferAttribute(mesh.geometry.getAttribute('color'), hit.face!.a).getHex()
  }
  const asphalt = new Color(paint.asphalt).getHex()
  expect.soft(visible(0.18, 97.5), 'outer bend at Bussorah Street').toBe(asphalt)
  for (const [x, z] of [[0, 99.5], [-62.2, 100]]) {
    for (const shift of [-3.1, 0, 3.1]) {
      expect.soft(visible(x, z + shift), `intersection at ${x}, ${z + shift}`).toBe(asphalt)
    }
  }
  expect(visible(-3.29, 110)).toBe(new Color(paint.limewash).getHex())
  mesh.geometry.dispose()
  mesh.material.dispose()
})

it('bakes finite, bounded street geometry with a separate night window pass', () => {
  const meshes = [buildPaving(), ...terraces.map(buildTerrace).flatMap((b) => [b.masonry, b.glass])]
  let triangles = 0
  for (const mesh of meshes) {
    expect(mesh.boundingSphere?.radius).toBeGreaterThan(0)
    expect(Number.isFinite(mesh.boundingSphere?.radius)).toBe(true)
    triangles += mesh.getAttribute('position').count / 3
    mesh.dispose()
  }
  expect(triangles).toBeLessThan(40000)
})

it('opens the mosque forecourt up to the signed arch and keeps the doorway solid', () => {
  active.def = getDistrict('kampongglam')
  expect(approach('kampongglam', -3, -14)).toEqual([-3, -14])
  const p = new Vector3(-3, 0, -14)
  for (let i = 0; i < 14; i++) {
    p.z -= 0.1
    resolveCircle(p, 0.38)
  }
  expect(p.z).toBeLessThan(-14.5)
  expect(p.z).toBeGreaterThan(-15.4)
})
