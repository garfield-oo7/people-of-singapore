import { WALK_RECT } from '../../../../shared/net/config'
import { buildLane, curbPose, type Way } from '../../traffic/lanes'
import type { DistrictTraffic } from '../../traffic/simulation'
import { RAFFLES_OSM } from './osm.generated'

const { roads, crossings } = RAFFLES_OSM
const rect = WALK_RECT.raffles

// One-way tags from scripts/osm/data/raffles.snapshot.json.
const westbound = [479332226, 798221355, 1200991649, 23132204, 747798873]
  .map((id): Way => ({ id, oneway: 'yes', offset: -1.55, elevation: [0.055, 0.055] }))
const marketOffset = new Map([[738898808, 1.45], [747798873, 1.85]])
const market = [747810836, 22921314, 747787066, 747787065, 633419647, 747798875, 747798874, 738898809, 738898808, 747798873]
  .map((id): Way => ({ id, oneway: 'yes', offset: marketOffset.get(id) ?? 0.4, elevation: [0.055, 0.055] }))

// Off-street access south of Malacca. Keep cars away from the yellow-lined through road.
const access = roads.find((r) => r.id === 878471316)!
export const rafflesTraffic: DistrictTraffic = {
  routes: [
    {
      lane: buildLane('battery-chulia', roads, westbound, crossings, rect),
      speed: 7.2,
      fleet: ['car', 'taxi', 'bus', 'car'],
      phoneFleet: ['car', 'taxi', 'bus'],
    },
    {
      lane: buildLane('dalmeida-market', roads, market, crossings, rect),
      speed: 5.9,
      fleet: ['taxi', 'car', 'car', 'car'],
      phoneFleet: ['car', 'car'],
    },
  ],
  parked: [10.5, 16.3].map((metres) => curbPose(access, access.pts[0], metres, 1.03, 0.055)),
}
