import type { AABB } from '../layout'
import { projectToLane, type Lane } from './lanes'

export const VEHICLES = {
  car: { width: 1.86, length: 4.32, height: 1.48 },
  taxi: { width: 1.86, length: 4.32, height: 1.68 },
  bus: { width: 2.46, length: 10.2, height: 3.18 },
}

export type VehicleKind = keyof typeof VEHICLES
export type Pedestrian = { x: number; y: number; z: number }
export type ParkedCar = Pedestrian & { yaw: number }
export type TrafficRoute = {
  lane: Lane
  speed: number
  fleet: readonly VehicleKind[]
  phoneFleet: readonly VehicleKind[]
}
export type DistrictTraffic = { routes: readonly TrafficRoute[]; parked: readonly ParkedCar[] }

export const STEP = 1 / 30
const GAP = 1.55
const BRAKE = 6
const ACCEL = 2.7
const REENTRY = 2.5

type Vehicle = { kind: VehicleKind; at: number; speed: number; waiting: number }

export function spawnTraffic(route: TrafficRoute, phone: boolean): Vehicle[] {
  const fleet = phone ? route.phoneFleet : route.fleet
  return fleet.map((kind, i) => ({
    kind, at: route.lane.length * (i + 0.4) / fleet.length, speed: route.speed, waiting: 0,
  }))
}

/** Advance one lane from front to back, so a stopped lead vehicle builds a queue in the same tick. */
export function stepTraffic(route: TrafficRoute, fleet: Vehicle[], people: readonly Pedestrian[]) {
  const { lane, speed } = route
  const pedestrians = people.flatMap((p) => {
    const hit = projectToLane(lane, p)
    if (hit.distance > 2.2 || Math.abs(p.y - hit.y) > 1.4) return []
    return [{ ...hit, crossing: lane.crossings.find((c) => Math.abs(c.at - hit.at) < 2.3) }]
  })
  const onLane = fleet.filter((v) => !v.waiting).sort((a, b) => b.at - a.at)
  let tail = onLane.at(-1)
  // Re-enter the same directed lane only when the entrance and its pedestrian gap are clear.
  for (const v of fleet) {
    if (!v.waiting) continue
    v.waiting = Math.max(STEP, v.waiting - STEP)
    const half = VEHICLES[v.kind].length / 2
    if (v.waiting > STEP || pedestrians.some((p) => p.at < half * 2 + GAP)) continue
    if (tail && tail.at < half * 2 + VEHICLES[tail.kind].length / 2 + GAP) continue
    v.at = half
    v.speed = 0
    v.waiting = 0
    onLane.push(v)
    tail = v
  }

  let lead: Vehicle | undefined
  for (const v of onLane) {
    const { width, length } = VEHICLES[v.kind]
    const half = length / 2
    let stopAt = lead ? lead.at - VEHICLES[lead.kind].length / 2 - half - GAP : Infinity
    for (const p of pedestrians) {
      if (p.at < v.at - half || (!p.crossing && p.distance > width / 2 + 0.55)) continue
      const line = p.crossing ? Math.min(p.crossing.at - 1.1, p.at) : p.at
      stopAt = Math.min(stopAt, line - half - 0.85)
    }
    const remaining = Math.max(0, stopAt - v.at)
    const target = Math.min(speed, Math.sqrt(2 * BRAKE * remaining))
    v.speed = Math.max(v.speed - BRAKE * STEP, Math.min(v.speed + ACCEL * STEP, target))
    const advance = Math.min(v.speed * STEP, remaining)
    v.at += advance
    if (advance === remaining) v.speed = 0
    if (v.at >= lane.length - half) {
      v.waiting = REENTRY
      continue
    }
    lead = v
  }
}

/** The static nav/collision grid sees the same rotated footprint as the visible sedan. */
export function parkedColliders(cars: readonly ParkedCar[]): AABB[] {
  const { length, width, height } = VEHICLES.car
  return cars.map(({ x, y, z, yaw }) => {
    const s = Math.abs(Math.sin(yaw)), c = Math.abs(Math.cos(yaw))
    const dx = (length * s + width * c) / 2, dz = (length * c + width * s) / 2
    return { min: [x - dx, y, z - dz], max: [x + dx, y + height, z + dz] }
  })
}
