import { WALK_RECT } from '../../../../shared/net/config'
import { buildLane, curbPose } from '../../traffic/lanes'
import type { DistrictTraffic } from '../../traffic/simulation'
import { marinaBayWays } from '../../traffic/ways'
import { MB_OSM } from './osm.generated'
import { driveHeight, PARKING_WAY, ROAD_Y, roadGradePoints } from './roadGrade'

// The pedestrian extension goes beyond the traffic lanes' original coverage.
const rect = { ...WALK_RECT.marinabay, maxX: 75, minZ: -95, maxZ: 190 }
const { crossings } = MB_OSM
const south = 'esplanade-fullerton-south'
const north = 'fullerton-esplanade-north'
const routeIds = new Set(Object.values(marinaBayWays).flat().map(({ id }) => id))
const bridgeRoads = MB_OSM.roads.filter((r) => routeIds.has(r.id))
  .map((r) => ({ ...r, pts: roadGradePoints(r.pts) }))
const ways = (id: keyof typeof marinaBayWays) => marinaBayWays[id].map(way => ({ ...way, elevation: driveHeight }))
const access = MB_OSM.roads.find((r) => r.id === PARKING_WAY)!

export const mbTraffic: DistrictTraffic = {
  // Both bridge approaches have open views past the available near-city road deck.
  movingEnabled: false,
  routes: [
    {
      lane: buildLane(south, bridgeRoads, ways(south), crossings.filter((c) => c.id === 2466494350), rect),
      speed: 8.6,
      fleet: ['taxi', 'car', 'bus', 'car', 'car'],
      phoneFleet: ['car', 'bus', 'taxi'],
    },
    {
      lane: buildLane(north, bridgeRoads, ways(north), crossings.filter((c) => c.id === 5136107116), rect),
      speed: 8,
      fleet: ['car', 'taxi', 'car'],
      phoneFleet: ['taxi', 'car'],
    },
  ],
  parked: [9, 17].map((metres) => curbPose(access, access.pts[0], metres, 1.12, ROAD_Y)),
}
