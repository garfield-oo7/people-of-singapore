import * as THREE from 'three'

// The seated pose for a rig with no sitting clip, laid over whatever clip just played: thighs forward along
// the seat, shins down, the body lowered until the hips rest on the seat. The modular rig's feet are IK
// targets hung off its root, so they are carried to the ends of the shins. `k` blends it in: 0 standing,
// 1 seated.

type Leg = { thigh: THREE.Object3D; shin: THREE.Object3D; ankle: THREE.Object3D; foot: THREE.Object3D | null; footRest: THREE.Vector3 }
export type Legs = { legs: Leg[]; /** standing hip height above the feet, m (measured the first time they sit) */ hip: number }

export function findLegs(root: THREE.Object3D): Legs | null {
  const legs: Leg[] = []
  for (const s of ['L', 'R']) {
    // GLTFLoader drops the '.' from node names: UpperLeg.L → UpperLegL
    const thigh = root.getObjectByName(`UpperLeg${s}`)
    const shin = root.getObjectByName(`LowerLeg${s}`)
    const ankle = root.getObjectByName(`LowerLeg${s}_end`)
    const foot = root.getObjectByName(`Foot${s}`) ?? null
    if (!thigh || !shin || !ankle) return null
    legs.push({ thigh, shin, ankle, foot, footRest: new THREE.Vector3() })
  }
  return { legs, hip: 0 }
}

const v = { a: new THREE.Vector3(), b: new THREE.Vector3(), dir: new THREE.Vector3(), side: new THREE.Vector3() }
const q = { world: new THREE.Quaternion(), parent: new THREE.Quaternion(), turn: new THREE.Quaternion(), local: new THREE.Quaternion(), body: new THREE.Quaternion() }

/** Turn `bone` (towards its child `tip`) to point along the world direction `to`, by k. */
function aim(bone: THREE.Object3D, tip: THREE.Object3D, to: THREE.Vector3, k: number) {
  bone.updateWorldMatrix(true, false)
  tip.updateWorldMatrix(false, false)
  bone.getWorldPosition(v.a)
  tip.getWorldPosition(v.b)
  const from = v.b.sub(v.a).normalize()
  bone.getWorldQuaternion(q.world)
  q.turn.setFromUnitVectors(from, to)
  bone.parent!.getWorldQuaternion(q.parent)
  q.local.copy(q.parent).invert().multiply(q.turn).multiply(q.world)
  bone.quaternion.slerp(q.local, k)
}

/**
 * Seat the character. `body` is the group the rig hangs in (its parent is the person's feet, turned the way
 * they face); `seat` is the seat's height above those feet. Returns how far to lower `body`.
 */
export function seatLegs(body: THREE.Object3D, legs: Legs, k: number, seat: number) {
  const place = body.parent!
  place.updateWorldMatrix(true, false)
  if (k <= 0.001) {
    for (const l of legs.legs) if (l.foot) l.footRest.copy(l.foot.position)
    return 0
  }
  if (!legs.hip) {
    legs.legs[0].thigh.updateWorldMatrix(true, false)
    legs.hip = place.worldToLocal(legs.legs[0].thigh.getWorldPosition(v.a)).y
  }
  place.getWorldQuaternion(q.body)
  for (const l of legs.legs) {
    const side = Math.sign(place.worldToLocal(l.thigh.getWorldPosition(v.side)).x) || 1
    aim(l.thigh, l.shin, v.dir.set(0.12 * side, -0.08, 1).normalize().applyQuaternion(q.body), k)
    aim(l.shin, l.ankle, v.dir.set(0.04 * side, -1, 0.1).normalize().applyQuaternion(q.body), k)
    if (l.foot?.parent) {
      l.ankle.updateWorldMatrix(true, false)
      const at = l.foot.parent.worldToLocal(l.ankle.getWorldPosition(v.a))
      l.foot.position.copy(l.footRest).lerp(at, k)
    }
  }
  // the hip joint sits about 0.1 m above the seat surface
  return Math.max(0, legs.hip - (seat + 0.1)) * k
}
