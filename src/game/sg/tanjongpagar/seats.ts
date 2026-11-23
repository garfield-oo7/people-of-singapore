import { inWalk } from '@shared/net/config'
import type { AABB } from '../../layout'
import type { Seat } from '../../sit/seat'
import { KOPI_STOOLS, shelterSeat, STONE_STOOLS, stoolsAround, tableBlock } from '../furniture'
import { KOPI_TABLES, STONE_TABLES, STOPS, stopPose } from './layout'

// Every place to sit in Tanjong Pagar: the kopitiam stools, the void deck's stone stools and the bus shelter
// benches. Add new seats here; index.ts makes each one solid and sittable.

export const TP_SEATS: Seat[] = [
  ...KOPI_TABLES.flatMap(([x, z]) => stoolsAround(x, z, KOPI_STOOLS)),
  ...STONE_TABLES.flatMap(([x, z]) => stoolsAround(x, z, STONE_STOOLS)),
  ...STOPS.map((s) => {
    const p = stopPose(s)
    return shelterSeat(p.x, p.z, p.yaw)
  }),
  // stopPose puts stop 05429's shelter at x -89, beyond the walkable square: no seat there
].filter((s) => inWalk('tanjongpagar', s.x, s.z, -1.5))

/** The tables the stools stand round. */
export const TP_TABLES: AABB[] = [
  ...KOPI_TABLES.map(([x, z]) => tableBlock(x, z, 0.45, 0.94)),
  ...STONE_TABLES.map(([x, z]) => tableBlock(x, z, 0.62, 0.95)),
]
