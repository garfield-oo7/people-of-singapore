import { WALK_RECT } from '../../../../shared/net/config'
import { buildLane } from '../../traffic/lanes'
import type { DistrictTraffic } from '../../traffic/simulation'
import { tanjongPagarWays } from '../../traffic/ways'
import { TP_OSM } from './osm.generated'

const { roads, crossings } = TP_OSM
const rect = WALK_RECT.tanjongpagar
const south = 'tanjong-pagar-south'
const north = 'craig-tanjong-pagar-north'

export const tpTraffic: DistrictTraffic = {
  // The mapped south exit stays visible along the open Tanjong Pagar Road approach.
  movingEnabled: false,
  routes: [
    {
      lane: buildLane(south, roads, tanjongPagarWays[south], crossings, rect),
      speed: 7.7,
      fleet: ['car', 'taxi', 'car', 'car', 'car'],
      phoneFleet: ['car', 'taxi'],
    },
    {
      lane: buildLane(north, roads, tanjongPagarWays[north], crossings.filter(c => c.id === 2601329608), rect),
      speed: 7.1,
      fleet: ['taxi', 'bus', 'car'],
      phoneFleet: ['bus', 'car'],
    },
  ],
  // Both the kit cars and their colliders already live in the district's static layout.
  parked: [],
}
