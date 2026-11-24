import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Frustum, Matrix4, Mesh } from 'three'
import { expect, it } from 'vitest'
import { intersectsMeshBins, intersectsMeshBox, triangleBinBounds } from './culling'

const clip = new Frustum().setFromProjectionMatrix(new Matrix4())

it('rejects an off-camera box even if its sphere overlaps, and retains touching boxes', () => {
  const mesh = new Mesh(new BoxGeometry(1, 20, 1))
  mesh.intersectsFrustum = intersectsMeshBox
  mesh.position.x = 2
  mesh.updateMatrixWorld()
  expect(clip.intersectsObject(mesh)).toBe(true)
  expect(mesh.intersectsFrustum(clip)).toBe(false)
  mesh.position.x = 1.5
  mesh.updateMatrixWorld()
  expect(mesh.intersectsFrustum(clip)).toBe(true)
})

it('culls the gap between skyline bins and retains a triangle that crosses a bin boundary', () => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    -10, 0, 0, -9, 0, 0, -10, 1, 0,
    9, 0, 0, 10, 0, 0, 10, 1, 0,
    0.5, 0.5, 0,
  ], 3))
  geometry.setIndex([0, 1, 2, 3, 4, 5])
  const mesh = new Mesh(geometry)
  expect(clip.intersectsObject(mesh)).toBe(true)
  expect(intersectsMeshBins(mesh, clip, triangleBinBounds(geometry, 2))).toBe(false)

  geometry.setIndex([0, 1, 2, 3, 4, 5, 3, 4, 6])
  const bounds = triangleBinBounds(geometry, 2)
  expect(intersectsMeshBins(mesh, clip, bounds)).toBe(true)
  mesh.position.z = -2
  mesh.updateMatrixWorld()
  expect(intersectsMeshBins(mesh, clip, bounds)).toBe(false)
})
