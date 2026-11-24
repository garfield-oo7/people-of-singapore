import { Box3, Vector3, type BufferGeometry, type Frustum, type FrustumArray, type Mesh } from 'three'

const worldBox = new Box3()

export function intersectsMeshBox(this: Mesh, frustum: Frustum | FrustumArray) {
  const geometry = this.geometry
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  return frustum.intersectsBox(worldBox.copy(geometry.boundingBox!).applyMatrix4(this.matrixWorld))
}

export function triangleBinBounds(geometry: BufferGeometry, cellSize: number): Box3[] {
  const bins = new Map<string, Box3>()
  const positions = geometry.getAttribute('position')
  const { index } = geometry
  const count = index?.count ?? positions.count
  const a = new Vector3()
  const b = new Vector3()
  const c = new Vector3()
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(positions, index?.getX(i) ?? i)
    b.fromBufferAttribute(positions, index?.getX(i + 1) ?? i + 1)
    c.fromBufferAttribute(positions, index?.getX(i + 2) ?? i + 2)
    const x = Math.floor((a.x + b.x + c.x) / (3 * cellSize))
    const z = Math.floor((a.z + b.z + c.z) / (3 * cellSize))
    const key = `${x},${z}`
    let box = bins.get(key)
    if (!box) {
      box = new Box3()
      bins.set(key, box)
    }
    box.expandByPoint(a).expandByPoint(b).expandByPoint(c)
  }
  return [...bins.values()]
}

export function intersectsMeshBins(mesh: Mesh, frustum: Frustum | FrustumArray, bins: readonly Box3[]) {
  return bins.some((bin) => frustum.intersectsBox(worldBox.copy(bin).applyMatrix4(mesh.matrixWorld)))
}
