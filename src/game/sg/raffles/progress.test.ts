import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { progress } from './layout'
import { progressRibbon } from './progress'

it('preserves the open curl, eye and height of Progress and Advancement', () => {
  const geometry = progressRibbon(progress.bronze)
  geometry.computeBoundingBox()
  expect(geometry.boundingBox!.min.y).toBe(0)
  expect(geometry.boundingBox!.max.y + progress.drum).toBeCloseTo(8.5)
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }))
  const hits = (x: number, y: number) =>
    new Raycaster(new Vector3(x, y, 5), new Vector3(0, 0, -1), 0, 5).intersectObject(mesh).length
  expect(hits(-0.21, 5.8)).toBe(0)
  expect(hits(-0.21, 6.55)).toBeGreaterThan(0)
  expect(hits(0, 4)).toBe(0)
  expect(hits(0, 1)).toBeGreaterThan(0)
  const pos = geometry.getAttribute('position')
  const indices = geometry.index!.array
  let minRadius = Infinity
  for (let i = 0; i < indices.length; i += 3) {
    const centre = new Vector3()
    for (let j = 0; j < 3; j++) centre.add(new Vector3().fromBufferAttribute(pos, indices[i+j]))
    minRadius = Math.min(minRadius, Math.hypot(centre.x, centre.z) / 3)
  }
  expect(minRadius).toBeGreaterThan(1.7)
})
