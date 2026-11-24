import { buildLane, curbPose, type Way } from '../../traffic/lanes'
import type { DistrictTraffic } from '../../traffic/simulation'
import { rafflesWays } from '../../traffic/ways'
import { RAFFLES_OSM } from './osm.generated'

const { roads, crossings } = RAFFLES_OSM
function lane(id: keyof typeof rafflesWays) {
  const ways = rafflesWays[id].map((way): Way => ({ ...way, elevation: [0.055, 0.055] }))
  return buildLane(id, roads, ways, crossings)
}

// Off-street access south of Malacca. Keep cars away from the yellow-lined through road.
const access = roads.find((r) => r.id === 878471316)!
export const rafflesTraffic: DistrictTraffic = {
  movingEnabled: true,
  routes: [
    {
      lane: lane('battery-chulia'),
      speed: 7.2,
      fleet: ['car', 'taxi', 'bus', 'car'],
      phoneFleet: ['car', 'taxi', 'bus'],
    },
    {
      lane: lane('dalmeida-market'),
      speed: 5.9,
      fleet: ['taxi', 'car', 'car', 'car'],
      phoneFleet: ['car', 'car'],
    },
  ],
  parked: [10.5, 16.3].map((metres) => curbPose(access, access.pts[0], metres, 1.03, 0.055)),
}
