import type { AABB } from '../../layout'
import type { Seat } from '../../sit/seat'
import { tableBlock } from '../furniture'
import type { Pt } from '../osm'
import { inPark, parkYaw } from './layout'

// Every place to sit in Raffles Place. Add new seats (seat walls, steps, moved benches) to RAFFLES_SEATS;
// index.ts makes each one solid and sittable. World.tsx draws the benches and lunch tables from the same lists.

/** The park benches: down both promenades at u = ±BENCH_U, at these v (park coordinates). */
export const BENCH_U = 10.5
export const BENCH_V = [-36, -18, -6, 6, 18, 36]
/** The lunch tables by the canteen, a stool either side (world x/z). */
export const LUNCH_TABLES: Pt[] = [
  [-18.6, -8],
  [-20.4, 13],
]
/** A lunch stool's distance from its table's centre. */
export const LUNCH_STOOL = 1.08

/** The pavers stand 0.1 m above zero (index.ts `ground`). */
const PAVERS = 0.1

export const RAFFLES_SEATS: Seat[] = [
  // slats 0.72 m up, room for three between the arm rests; backless, so they face the lawn
  ...[-1, 1].flatMap((side) =>
    BENCH_V.map((v) => {
      const [x, z] = inPark(side * BENCH_U, v)
      return { x, z, h: 0.722 - PAVERS, yaw: parkYaw + (side * Math.PI) / 2 + Math.PI, w: 2.1 }
    }),
  ),
  // stool tops 0.645 m up, each facing its table
  ...LUNCH_TABLES.flatMap(([x, z]) =>
    [-1, 1].map((side) => ({ x: x + side * LUNCH_STOOL, z, h: 0.645 - PAVERS, yaw: (-side * Math.PI) / 2, w: 0.6 })),
  ),
]

/** The lunch tables themselves. */
export const RAFFLES_TABLES: AABB[] = LUNCH_TABLES.map(([x, z]) => tableBlock(x, z, 0.79, 1.07))
