import * as T from 'three'
import { afterAll, expect, it, vi } from 'vitest'
import { buildSkyline } from './skyline'
import { museumCentre } from './museum'
import { fullertonFrontages } from './frontageLayout'

vi.mock('@/lib/palette', () => import('../../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))

const skyline = buildSkyline()
const material = new T.MeshBasicMaterial()
const surfaces = [new T.Mesh(skyline.plain, material), new T.Mesh(skyline.glass, material)]
const ray = new T.Raycaster()

afterAll(() => {
  for (const geometry of Object.values(skyline)) geometry.dispose()
  material.dispose()
})

it('renders a canopy overhead and leaves the eye-level shopfront recessed', () => {
  const edge = fullertonFrontages[0]
  const centre = edge.length / 14
  const [x, z] = edge.at(centre, 1)
  const outward = new T.Vector3(Math.sin(edge.yaw), 0, Math.cos(edge.yaw))

  ray.set(new T.Vector3(x, 1.65, z), outward.negate())
  const glass = ray.intersectObjects(surfaces)[0]?.distance ?? 0
  expect(glass).toBeGreaterThan(2.4)
  expect(glass).toBeLessThan(2.5)

  ray.set(new T.Vector3(x, 2.2, z), new T.Vector3(0, 1, 0))
  expect(ray.intersectObjects(surfaces)[0]?.point.y).toBeGreaterThan(3.6)
  expect(ray.intersectObjects(surfaces)[0]?.point.y).toBeLessThan(4)
})

it('raises one northern museum finger above the low west-facing windows', () => {
  const roof = skyline.petals.getAttribute('position')
  let north = -Infinity
  let west = -Infinity
  for (let i = 0; i < roof.count; i++) {
    const x = roof.getX(i), y = roof.getY(i), z = roof.getZ(i)
    if (z < museumCentre.z - 30) north = Math.max(north, y)
    if (x < museumCentre.x - 24) west = Math.max(west, y)
  }
  expect(north).toBeCloseTo(62)
  expect(west).toBeGreaterThan(30)
  expect(west).toBeLessThan(39)
})
