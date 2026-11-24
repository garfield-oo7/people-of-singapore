import { describe, expect, it } from 'vitest'
import type { OsmRoad } from '../sg/osm'
import { buildLane, lanePose } from './lanes'
import { spawnTraffic, STEP, stepTraffic, VEHICLES, type Pedestrian, type TrafficRoute } from './simulation'

const road: OsmRoad = {
  id: 1, width: 7, name: 'Test Road', kind: 'residential', lanes: 2, oneway: false, alley: false,
  pts: [[0, -10], [0, 115]],
}
const rect = { minX: -8, maxX: 8, minZ: 0, maxZ: 100 }
const lane = buildLane('southbound', [road], [{ id: 1, oneway: 'no' }],
  [{ id: 2, x: 0, z: 66, kind: 'zebra' }], rect)

describe('vehicle lanes', () => {
  it('offsets the two directions to their own left and clips both ends to the walk window', () => {
    const north = buildLane('northbound', [road], [{ id: 1, oneway: 'no', reverse: true }], [], rect)
    expect(lanePose(lane, 0)).toMatchObject({ x: 1.75, z: 0, yaw: 0 })
    expect(lanePose(north, 0)).toMatchObject({ x: -1.75, z: 100, yaw: Math.PI })
    expect(lanePose(lane, lane.length).z).toBe(100)
    expect(lanePose(north, north.length).z).toBe(0)
  })

  it('follows raw oneway=-1 even when the render importer marked the road two-way', () => {
    const reverse = buildLane('reverse', [road], [{ id: 1, oneway: '-1' }], [], rect)
    expect(lanePose(reverse, 0).z).toBe(100)
    expect(lanePose(reverse, reverse.length).z).toBe(0)
  })

  it('registers a kerb-side crossing in both directions and yields to a pedestrian in the far lane', () => {
    const wide = { ...road, width: 14 }
    const crossing = { id: 3, x: 6.9, z: 66, kind: 'zebra' } as const
    for (const reverse of [false, true]) {
      const lane = buildLane('wide-road', [wide], [{ id: 1, oneway: 'no', reverse }], [crossing], rect)
      expect(lane.crossings.map(({ id }) => id)).toEqual([3])
      const direction: TrafficRoute = { ...route, lane }
      const [car] = spawnTraffic(direction, true)
      const person = { x: reverse ? 3.5 : -3.5, z: 66, y: 0 }
      for (let i = 0; i < 600; i++) stepTraffic(direction, [car], [person])
      expect(car.speed).toBe(0)
      expect(lane.crossings[0].at - car.at - VEHICLES.car.length / 2).toBeCloseTo(1.95)
    }
  })
})

const route: TrafficRoute = { lane, speed: 7, fleet: ['car', 'taxi', 'bus'], phoneFleet: ['car', 'taxi'] }
function run(fleet: ReturnType<typeof spawnTraffic>, seconds: number, people: Pedestrian[] = []) {
  for (let i = 0; i < seconds / STEP; i++) stepTraffic(route, fleet, people)
}

describe('local traffic', () => {
  it('brakes for a crossing, leaves room between vehicles, and resumes in order', () => {
    const fleet = spawnTraffic(route, false)
    fleet.forEach((v, i) => { v.at = 7 + i * 17 })
    run(fleet, 20, [{ x: 2.9, y: 0, z: 66 }])
    const [rear, middle, lead] = fleet
    expect(fleet.map((v) => v.speed)).toEqual([0, 0, 0])
    expect(lead.at + VEHICLES.bus.length / 2).toBeCloseTo(66 - 1.95)
    for (const [a, b] of [[rear, middle], [middle, lead]]) {
      expect(b.at - a.at).toBeCloseTo((VEHICLES[a.kind].length + VEHICLES[b.kind].length) / 2 + 1.55)
    }
    const stopped = fleet.map((v) => v.at)
    run(fleet, 2)
    fleet.forEach((v, i) => expect(v.at).toBeGreaterThan(stopped[i]))
  })

  it('yields in the roadway and ignores the same horizontal position on another level', () => {
    const fleet = spawnTraffic(route, true)
    run(fleet, 5, [{ x: 1.75, y: 0.1, z: 41 }])
    expect(fleet[0].at).toBeCloseTo(41 - VEHICLES.car.length / 2 - 0.38, 2)
    run(fleet, 2, [{ x: 1.75, y: 4, z: 41 }])
    expect(fleet[0].at).toBeGreaterThan(41)
  })

  it('leaves at the exit, then waits offscreen for a clear entrance', () => {
    const [car] = spawnTraffic(route, true)
    car.at = 97
    run([car], 1)
    expect(car.waiting).toBeGreaterThan(0)
    run([car], 5, [{ x: 1.75, y: 0, z: 2 }])
    expect(car.waiting).toBeGreaterThan(0)
    run([car], 1)
    expect(car.waiting).toBe(0)
    expect(car.at).toBeCloseTo(VEHICLES.car.length / 2 + route.speed)
  })
})
