import type * as THREE from 'three'
import type { AABB } from '../layout'
import { active } from '../districts/active'

// Each bucket includes a six-metre apron for the player radius and follow camera.
const CELL_SIZE = 10
const APRON = 6
export const CAMERA_CLEARANCE = 0.35
const buckets = new WeakMap<AABB[], Map<string, number[]>>()
const empty: number[] = []
export function nearbyColliderIds(boxes: AABB[], x: number, z: number) {
  let grid = buckets.get(boxes)
  if (!grid) {
    grid = new Map()
    boxes.forEach(({ min, max }, id) => {
      for (let i = Math.floor((min[0] - APRON) / CELL_SIZE); i <= Math.floor((max[0] + APRON) / CELL_SIZE); i++) {
        for (let j = Math.floor((min[2] - APRON) / CELL_SIZE); j <= Math.floor((max[2] + APRON) / CELL_SIZE); j++) {
          const key = i + ',' + j
          const list = grid!.get(key)
          if (list) list.push(id)
          else grid!.set(key, [id])
        }
      }
    })
    buckets.set(boxes, grid)
  }
  return grid.get(Math.floor(x / CELL_SIZE) + ',' + Math.floor(z / CELL_SIZE)) ?? empty
}

/** Push a circle (the player) out of any static AABB it overlaps, in XZ. */
export function resolveCircle(pos: THREE.Vector3, r: number) {
  for (let pass = 0; pass < 2; pass++) {
    const boxes = active.def.colliders
    const all = r > APRON ? Array.from(boxes.keys()) : null
    let ids = all ?? nearbyColliderIds(boxes, pos.x, pos.z)
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i],
        b = boxes[id]
      if (b.min[1] > pos.y + 1.6 || b.max[1] < pos.y + 0.3) continue
      const cx = Math.min(Math.max(pos.x, b.min[0]), b.max[0])
      const cz = Math.min(Math.max(pos.z, b.min[2]), b.max[2])
      const dx = pos.x - cx
      const dz = pos.z - cz
      const d2 = dx * dx + dz * dz
      if (d2 >= r * r) continue
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2)
        pos.x += (dx / d) * (r - d)
        pos.z += (dz / d) * (r - d)
      } else {
        const l = pos.x - b.min[0]
        const rr = b.max[0] - pos.x
        const n = pos.z - b.min[2]
        const s = b.max[2] - pos.z
        const m = Math.min(l, rr, n, s)
        if (m === l) pos.x = b.min[0] - r
        else if (m === rr) pos.x = b.max[0] + r
        else if (m === n) pos.z = b.min[2] - r
        else pos.z = b.max[2] + r
      }
      const next = all ?? nearbyColliderIds(boxes, pos.x, pos.z)
      if (next !== ids) {
        ids = next
        const resume = ids.findIndex((candidate) => candidate > id)
        if (resume < 0) break
        i = resume - 1
      }
    }
  }
}

/** Keep walkers on dry paving beneath a footbridge. Slide along the shore or the low soffit. */
export function constrainUnderpass(pos: THREE.Vector3, beforeX: number, beforeZ: number) {
  const bridges = active.def.footbridges
  if (!bridges) return
  const closed = (x: number, z: number) => bridges.lowerClosed(x, z) && bridges.deckAt(x, z, pos.y) < 0
  if (!closed(pos.x, pos.z)) return
  if (!closed(beforeX, pos.z)) pos.x = beforeX
  else if (!closed(pos.x, beforeZ)) pos.z = beforeZ
  else pos.set(beforeX, pos.y, beforeZ)
}

/** Distance along a ray to the first static AABB, for camera collision. */
export function rayDistance(o: THREE.Vector3, d: THREE.Vector3, max: number) {
  let best = max
  const boxes = active.def.cameraColliders ?? active.def.colliders
  const dx = d.x * max,
    dz = d.z * max
  // A ray segment of at most two aprons fits in its midpoint bucket.
  // Subdivide longer sightlines and test each candidate only once.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / (2 * APRON)))
  let ids: Iterable<number>
  if (steps === 1) ids = nearbyColliderIds(boxes, o.x + dx / 2, o.z + dz / 2)
  else if (!Number.isFinite(steps) || steps >= boxes.length) ids = boxes.keys()
  else {
    const along = new Set<number>()
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps
      for (const id of nearbyColliderIds(boxes, o.x + t * dx, o.z + t * dz)) along.add(id)
    }
    ids = along
  }
  for (const id of ids) {
    const b = boxes[id]
    if (b.movementOnly) continue
    let tmin = 0
    let tmax = best
    let hit = true
    for (let a = 0; a < 3; a++) {
      const oa = a === 0 ? o.x : a === 1 ? o.y : o.z
      const da = a === 0 ? d.x : a === 1 ? d.y : d.z
      if (Math.abs(da) < 1e-8) {
        if (oa < b.min[a] || oa > b.max[a]) {
          hit = false
          break
        }
      } else {
        let t1 = (b.min[a] - oa) / da
        let t2 = (b.max[a] - oa) / da
        if (t1 > t2) [t1, t2] = [t2, t1]
        tmin = Math.max(tmin, t1)
        tmax = Math.min(tmax, t2)
        if (tmin > tmax) {
          hit = false
          break
        }
      }
    }
    if (hit && tmin > 0.05 && tmin < best) best = tmin
  }
  return best
}

/** Keep the smoothed follow camera on the player's side of the first wall. */
export function constrainFollowCamera(anchor: THREE.Vector3, position: THREE.Vector3, direction: THREE.Vector3) {
  direction.subVectors(position, anchor)
  const length = direction.length()
  if (length === 0) return
  direction.multiplyScalar(1 / length)
  const hit = rayDistance(anchor, direction, length + CAMERA_CLEARANCE)
  if (hit < length + CAMERA_CLEARANCE) {
    position.copy(anchor).addScaledVector(direction, Math.max(0, hit - CAMERA_CLEARANCE))
  }
}
