import type { Mesh, Object3D } from 'three'

// Three still visits descendants when a parent has matrixWorldAutoUpdate=false.
// Skip the subtree only when its entire drawing is already in the merged mesh.
function skipUpdate() {}

export function retireMerged(root: Object3D, sources: Object3D[]) {
  const merged = new Set(sources)
  function mark(object: Object3D): boolean {
    if (merged.has(object)) return true
    if ((object as Mesh).isMesh || !object.children.length) return false
    let all = true
    for (const child of object.children) if (!mark(child)) all = false
    if (all) merged.add(object)
    return all
  }
  mark(root)
  const retired: { object: Object3D; visible: boolean; update: Object3D['updateMatrixWorld'] }[] = []
  for (const object of merged) {
    if (object === root || (object.parent !== root && object.parent && merged.has(object.parent))) continue
    retired.push({ object, visible: object.visible, update: object.updateMatrixWorld })
    object.visible = false
    object.updateMatrixWorld = skipUpdate
  }
  return () => {
    for (const { object, visible, update } of retired) {
      object.visible = visible
      object.updateMatrixWorld = update
    }
  }
}
