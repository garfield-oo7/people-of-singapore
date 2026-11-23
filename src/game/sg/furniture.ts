import type { AABB } from '../layout'
import { PLACE_W } from '../sit/places'
import type { Seat } from '../sit/seat'

// Where people sit on the shared street furniture. kit.tsx draws these numbers and the districts turn them
// into seats, so a stool you see is a stool you can sit on.

type Stools = { r: number; top: number; angles: readonly number[] }
/** Kopitiam marble table (KopiTable): four plastic stools round it. */
export const KOPI_STOOLS: Stools = { r: 0.7, top: 0.46, angles: [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2] }
/** Void-deck stone table (StoneTable): four stone stools on the diagonals. */
export const STONE_STOOLS: Stools = { r: 1.0, top: 0.45, angles: [0.7, 2.27, 3.84, 5.41] }
/** The bus shelter's bench (BusShelter), in the shelter's frame: +Z faces the road. */
export const SHELTER_BENCH = { x: -1.2, z: -0.5, top: 0.66, w: 4.2 }

/** The stools round a table standing at (x, z), each facing the table. */
export const stoolsAround = (x: number, z: number, s: Stools): Seat[] =>
  s.angles.map((a) => ({ x: x + Math.sin(a) * s.r, z: z + Math.cos(a) * s.r, h: s.top, yaw: a + Math.PI, w: PLACE_W }))

/** The bench in a bus shelter standing at (x, z) turned by `yaw`, facing the road. */
export function shelterSeat(x: number, z: number, yaw: number): Seat {
  const { x: lx, z: lz } = SHELTER_BENCH
  return { x: x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z: z - lx * Math.sin(yaw) + lz * Math.cos(yaw), h: SHELTER_BENCH.top, yaw, w: SHELTER_BENCH.w }
}

/** A round table top of radius r at (x, z) as a solid block up to `top`, so nobody walks (or stands up) into it. */
export const tableBlock = (x: number, z: number, r: number, top: number): AABB => ({ min: [x - r, 0, z - r], max: [x + r, top, z + r] })
