import type { Pt } from '../osm'

// The local origin is the middle of each terrace's short southern face.
// March 2026 panorama bearings and operator photographs are recorded in the frontage audit.
export const terraceYaw = -0.35
export const brewerkz = { x: -58.6, z: 189.4, width: 6.2, length: 13.4 }
export const jypsy = { x: -48.9, z: 166.7, width: 6.6, length: 19.2 }

export function terracePoint(terrace: typeof brewerkz, across: number, along: number): Pt {
  const c = Math.cos(terraceYaw), s = Math.sin(terraceYaw)
  return [terrace.x + c * across + s * along, terrace.z - s * across + c * along]
}

function rectangle(terrace: typeof brewerkz, x: number, z: number, width: number, depth: number) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([side, end]) =>
    terracePoint(terrace, x + side * width / 2, z + end * depth / 2))
}

export const jypsyTables = [-2.7, -7.3, -12, -16.6]
export const jypsyPosts = [-1, 1].flatMap(side => [-0.1, -6.4, -12.8, -19.1].map(z => ({ x: side * 3.2, z })))
export const brewerkzTables = [-3.2, -7.1, -10.9]
function obstacle(terrace: typeof brewerkz, x: number, z: number, width: number, depth: number, height: number) {
  return { ring: rectangle(terrace, x, z, width, depth), height }
}

export const diningFootprints = [
  ...[-1, 1].map(side => obstacle(brewerkz, side * brewerkz.width / 2, -brewerkz.length / 2, 0.16, brewerkz.length, 0.72)),
  ...[-1, 1].flatMap(side => [-brewerkz.length, -brewerkz.length / 2, 0].map(z =>
    obstacle(brewerkz, side * brewerkz.width / 2, z, 0.15, 0.15, 2.92))),
  obstacle(brewerkz, 0, 0, 0.46, 0.19, 2.86),
  obstacle(brewerkz, 1.46, 0, 3.3, 0.22, 0.72),
  obstacle(brewerkz, -2.46, 0, 1.18, 0.22, 0.72),
  ...brewerkzTables.map(z => obstacle(brewerkz, 0.9, z, 1.65, 1.82, 1.17)),
  obstacle(jypsy, 3, -11.08, 0.66, 16.1, 1.23),
  ...jypsyTables.map(z => obstacle(jypsy, 1.1, z, 1.32, 0.8, 1.08)),
  ...jypsyPosts.map(post => obstacle(jypsy, post.x, post.z, 0.095, 0.095, 3.16)),
]

const rampLength = 4.2
export const rampRise = 0.36
export const ramp = { x: -1.05, width: 1.55, length: rampLength, tilt: Math.atan(rampRise / rampLength) }
export const jypsyStep = { x: jypsy.width / 2, z: -1.3, width: 1.7, depth: 0.36, rise: 0.16 }

export function diningApproachHeight(x: number, z: number) {
  const c = Math.cos(terraceYaw), s = Math.sin(terraceYaw)
  const bx = x - brewerkz.x, bz = z - brewerkz.z
  const along = bx * s + bz * c
  const cross = bx * c - bz * s
  if (along >= -brewerkz.length && along <= 0 && Math.abs(cross) <= brewerkz.width / 2) return rampRise
  if (along >= 0 && along <= ramp.length && Math.abs(cross - ramp.x) <= ramp.width / 2)
    return rampRise * (1 - along / ramp.length)
  const jx = x - jypsy.x, jz = z - jypsy.z
  const longitudinal = jx * s + jz * c
  const lateral = jx * c - jz * s
  if (longitudinal >= -jypsy.length && longitudinal <= 0 && Math.abs(lateral) <= jypsy.width / 2) return 0.32
  const across = lateral - jypsyStep.x
  if (across >= 0 && across <= jypsyStep.depth && Math.abs(longitudinal - jypsyStep.z) <= jypsyStep.width / 2)
    return jypsyStep.rise
  return 0
}

export const rampRails = [-1, 1].map(side => {
  const x = ramp.x + side * ramp.width / 2
  return [terracePoint(brewerkz, x - 0.03, 0), terracePoint(brewerkz, x + 0.03, 0),
    terracePoint(brewerkz, x + 0.03, ramp.length), terracePoint(brewerkz, x - 0.03, ramp.length)]
})

// Green return facing the covered passage, behind the glazed promenade corner.
export const shakeDoor = { x: -44.8, z: 98.1, yaw: 2.7, depth: 7.3, left: -3.5, right: 8.2 }
export const shakeReturn = [
  [shakeDoor.left, 0], [shakeDoor.right, 0], [shakeDoor.right, -shakeDoor.depth], [shakeDoor.left, -shakeDoor.depth],
].map(([u, d]): Pt => [
  shakeDoor.x + u * Math.cos(shakeDoor.yaw) + d * Math.sin(shakeDoor.yaw),
  shakeDoor.z - u * Math.sin(shakeDoor.yaw) + d * Math.cos(shakeDoor.yaw),
])
