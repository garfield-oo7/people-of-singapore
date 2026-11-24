import { WALK_RECT } from '../../../../shared/net/config'
import { buildLane, type Way } from '../../traffic/lanes'
import type { DistrictTraffic } from '../../traffic/simulation'
import { TP_OSM } from './osm.generated'

const { roads, crossings } = TP_OSM
const rect = WALK_RECT.tanjongpagar
// One-way tags from scripts/osm/data/tanjongpagar.snapshot.json.
const southOffsets = new Map<number, Way['offset']>([
  [538922849, 0.8],
  [665485312, [1, -1.95]],
  [665485313, -1.95],
])
const south = [
  652384715, 538922849, 665485312, 665485313, 762804279, 641073307,
  538922850, 749414772, 641073310, 645263377, 640333890,
].map((id): Way => ({ id, oneway: 'yes', offset: southOffsets.get(id) ?? -0.55 }))
const craig = [752084776, 633183706, 641073304, 633183707]
  .map((id): Way => ({ id, oneway: 'no', reverse: true }))
const north = [652572546, 665485314, 481596966, 665485311, 538922847]
  .map((id): Way => ({ id, oneway: 'yes', offset: id === 481596966 ? [-0.4, -1.4] : -0.4 }))

export const tpTraffic: DistrictTraffic = {
  routes: [
    {
      lane: buildLane('tanjong-pagar-south', roads, south, crossings, rect),
      speed: 7.7,
      fleet: ['car', 'taxi', 'car', 'car', 'car'],
      phoneFleet: ['car', 'taxi'],
    },
    {
      lane: buildLane('craig-tanjong-pagar-north', roads, [...craig, ...north], crossings.filter(c => c.id === 2601329608), rect),
      speed: 7.1,
      fleet: ['taxi', 'bus', 'car'],
      phoneFleet: ['bus', 'car'],
    },
  ],
  // Both the kit cars and their colliders already live in the district's static layout.
  parked: [],
}
