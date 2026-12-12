import type * as THREE from 'three'

// Live positions of people in the district — used for player collision now,
// proximity + interaction in Phase 4.

export const bodies = new Map<string, THREE.Vector3>()

/** The player's live position (so people can turn to face you) and pose (sent to the live city). */
export const player = { pos: null as THREE.Vector3 | null, facing: 0, anim: 'idle' as 'idle' | 'walk' | 'run', sit: false }

export const BODY_R = 0.35
export const PLAYER_R = 0.38
const PLAYER_ID = 'player'
/** Bodies further apart than this vertically are on different floors and never collide. */
export const FLOOR_GAP = 1.6

/** Which way `id` leaves a body standing on exactly the same spot: fixed per pair, opposite for each side. */
function apart(id: string, other: string): [number, number] {
  const key = id < other ? `${id}|${other}` : `${other}|${id}`
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  const a = ((h >>> 0) / 2 ** 32) * Math.PI * 2
  const s = id < other ? 1 : -1
  return [Math.cos(a) * s, Math.sin(a) * s]
}

/** How far `pos` (radius r) must move on x/z to clear a body of radius rb at `b`; null when they don't touch. */
function separation(id: string, pos: THREE.Vector3, r: number, other: string, b: THREE.Vector3, rb: number): [number, number] | null {
  if (Math.abs(b.y - pos.y) > FLOOR_GAP) return null
  const dx = pos.x - b.x
  const dz = pos.z - b.z
  const min = r + rb
  const d2 = dx * dx + dz * dz
  if (d2 >= min * min) return null
  if (d2 < 1e-8) {
    const [ux, uz] = apart(id, other)
    return [ux * min, uz * min]
  }
  const d = Math.sqrt(d2)
  return [(dx / d) * (min - d), (dz / d) * (min - d)]
}

/** Pushes the player out of every resident, in full. */
export function resolveBodies(pos: THREE.Vector3, r: number) {
  for (const [id, b] of bodies) {
    const push = separation(PLAYER_ID, pos, r, id, b, BODY_R)
    if (!push) continue
    pos.x += push[0]
    pos.z += push[1]
  }
}

/**
 * Steps resident `id` off other residents and the player on its floor, moving `pos` at most
 * `maxStep` this frame so overlapping people drift apart instead of snapping. Only `pos` moves.
 */
export function resolveResidentBodies(id: string, pos: THREE.Vector3, maxStep: number) {
  let x = 0
  let z = 0
  const add = (other: string, b: THREE.Vector3, rb: number) => {
    if (b === pos) return
    const push = separation(id, pos, BODY_R, other, b, rb)
    if (!push) return
    x += push[0]
    z += push[1]
  }
  for (const [other, b] of bodies) if (other !== id) add(other, b, BODY_R)
  if (player.pos) add(PLAYER_ID, player.pos, PLAYER_R)
  const len = Math.hypot(x, z)
  if (len === 0) return
  const k = Math.min(1, maxStep / len)
  pos.x += x * k
  pos.z += z * k
}

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  ;(window as unknown as { __bodies?: typeof bodies }).__bodies = bodies
}
