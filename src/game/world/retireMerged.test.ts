import { Group, Mesh, Object3D } from 'three'
import { expect, it } from 'vitest'
import { retireMerged } from './retireMerged'

it('stops updates below merged branches, keeps live siblings current and restores the originals', () => {
  const root = new Group()
  const street = new Group()
  const row = new Group()
  const shop = new Mesh()
  const sign = new Mesh()
  const lamp = new Object3D()
  root.add(street)
  street.add(row, lamp, sign)
  const awning = new Group()
  row.add(awning)
  awning.add(shop)
  root.updateMatrixWorld()
  const restore = retireMerged(root, [shop, sign])
  expect(row.visible).toBe(false)
  expect(sign.visible).toBe(false)
  expect(street.visible).toBe(true)
  awning.position.y = 7
  shop.position.x = 4
  lamp.position.x = 3
  root.position.x = 10
  root.updateMatrixWorld(true)
  expect(lamp.matrixWorld.elements[12]).toBe(13)
  expect(awning.matrixWorld.elements[13]).toBe(0)
  expect(shop.matrixWorld.elements[12]).toBe(0)
  expect(shop.matrix.elements[12]).toBe(0)
  restore()
  root.updateMatrixWorld(true)
  expect(row.visible).toBe(true)
  expect(sign.visible).toBe(true)
  expect(shop.matrixWorld.elements[12]).toBe(14)
})
