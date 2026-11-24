import { WALK_RECT } from '../../../../shared/net/config'
import { buildLane, curbPose, type Way } from '../../traffic/lanes'
import type { DistrictTraffic } from '../../traffic/simulation'
import { MB_OSM } from './osm.generated'
import { driveHeight, PARKING_WAY, ROAD_Y, roadGradePoints } from './roadGrade'

const rect = WALK_RECT.marinabay
const { crossings } = MB_OSM
// One-way tags from scripts/osm/data/marinabay.snapshot.json. Reverse one-way
// 1545634125 is a tunnel parking aisle outside the walk window.
const south = [763010995, 35037537, 173779732, 22919331, 670664313]
const north = [479332225, 634751407, 1124074831, 173779730, 528539591, 35037538]
const bridgeRoads = MB_OSM.roads.filter((r) => south.includes(r.id) || north.includes(r.id))
  .map((r) => ({ ...r, pts: roadGradePoints(r.pts) }))
const ways = (ids: number[]) => ids.map((id): Way => ({ id, oneway: 'yes', offset: 1.5, elevation: driveHeight }))
const access = MB_OSM.roads.find((r) => r.id === PARKING_WAY)!

export const mbTraffic: DistrictTraffic = {
  routes: [
    {
      lane: buildLane('esplanade-fullerton-south', bridgeRoads, ways(south), crossings.filter((c) => c.id === 2466494350), rect),
      speed: 8.6,
      fleet: ['taxi', 'car', 'bus', 'car', 'car'],
      phoneFleet: ['car', 'bus', 'taxi'],
    },
    {
      lane: buildLane('fullerton-esplanade-north', bridgeRoads, ways(north), crossings.filter((c) => c.id === 5136107116), rect),
      speed: 8,
      fleet: ['car', 'taxi', 'car'],
      phoneFleet: ['taxi', 'car'],
    },
  ],
  parked: [9, 17].map((metres) => curbPose(access, access.pts[0], metres, 1.12, ROAD_Y)),
}
