import type { AABB } from '../layout'
import type { Seat } from './seat'

// A seat holds floor(w / PLACE_W) people side by side. Each one sits at a place: the sit mechanic offers,
// claims and draws places, never whole seats.

export const PLACE_W = 0.6
/** Each place's solid block is a square this wide, whichever way the seat faces (a turned rectangle's bounding box would wall in the stools round a table). */
const BLOCK = 0.6
/** A seat block always rises this far above the ground, so walking (which ignores anything under 0.3 m) bumps into it. */
const MIN_TOP = 0.35
/** The player's radius (src/game/player/Player.tsx). */
export const BODY_R = 0.38

/** One person's place on a seat: where they sit, the seat height above the ground there, and the way they face. */
export type Place = { readonly x: number; readonly z: number; readonly h: number; readonly yaw: number }

const forward = (yaw: number) => [Math.sin(yaw), Math.cos(yaw)] as const
/** Along the seat, to the sitter's right when they face `yaw`. */
const along = (yaw: number) => [Math.cos(yaw), -Math.sin(yaw)] as const

/** The places on a seat, PLACE_W apart and centred on it. */
export function placesOn(seat: Seat): Place[] {
  const n = Math.floor(seat.w / PLACE_W + 1e-6)
  const [ax, az] = along(seat.yaw)
  return Array.from({ length: n }, (_, i) => {
    const t = (i - (n - 1) / 2) * PLACE_W
    return { x: seat.x + ax * t, z: seat.z + az * t, h: seat.h, yaw: seat.yaw }
  })
}

/** The solid blocks of some seats: a BLOCK square per place, from the ground to the seat (at least MIN_TOP up). */
export function seatBlocks(seats: Seat[], ground: (x: number, z: number) => number): AABB[] {
  return seats.flatMap(placesOn).map((p) => {
    const top = ground(p.x, p.z) + Math.max(p.h, MIN_TOP)
    return { min: [p.x - BLOCK / 2, 0, p.z - BLOCK / 2], max: [p.x + BLOCK / 2, top, p.z + BLOCK / 2] }
  })
}

/** Does a circle of radius r at (x, z) touch a collider at walking height? */
export function touches(colliders: AABB[], x: number, z: number, r = BODY_R) {
  return colliders.some((b) => b.min[1] < 1.6 && b.max[1] > 0.3 && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r)
}

/** Where to try standing, relative to a place: [forward, along] in metres, in order of preference. */
const STAND_AT = [
  [0.72, 0],
  [-0.72, 0],
  [0, 0.72],
  [0, -0.72],
  [1.0, 0],
  [-1.0, 0],
] as const

/**
 * Where you stand to sit down at a place and where you end up when you get up: in front of it, else behind it
 * (a stool faces its table), else beside it (a stool between its table and a wall). Null when walled in.
 */
export function standPoint(p: Place, colliders: AABB[]): [number, number] | null {
  const [fx, fz] = forward(p.yaw)
  const [ax, az] = along(p.yaw)
  for (const [f, a] of STAND_AT) {
    const x = p.x + fx * f + ax * a
    const z = p.z + fz * f + az * a
    if (!touches(colliders, x, z)) return [x, z]
  }
  return null
}
