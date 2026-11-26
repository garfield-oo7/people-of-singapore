import type { AABB } from '../layout'
import type { Pt } from '../sg/osm'
import { footprintColliders } from './footprint'
import { lanePose, segmentPose, type Lane } from './lanes'

export const VEHICLES = {
  car: { width: 1.86, length: 4.32, height: 1.48 },
  taxi: { width: 1.86, length: 4.32, height: 1.68 },
  bus: { width: 2.46, length: 10.2, height: 3.18 },
}

export type VehicleKind = keyof typeof VEHICLES
export type VehiclePose = ReturnType<typeof lanePose>
type VehicleSize = (typeof VEHICLES)[VehicleKind]
export type Pedestrian = { x: number; y: number; z: number }
export type ParkedCar = Pedestrian & { yaw: number }
export type TrafficRoute = {
  lane: Lane
  speed: number
  fleet: readonly VehicleKind[]
  phoneFleet: readonly VehicleKind[]
}
export type DistrictTraffic = { movingEnabled: boolean; routes: readonly TrafficRoute[]; parked: readonly ParkedCar[] }

export const STEP = 1 / 30
const GAP = 1.55
const BRAKE = 6
const ACCEL = 2.7
const REENTRY = 2.5
const PEDESTRIAN_RADIUS = 0.38
const PEDESTRIAN_HEIGHT = 1.75
const CONTACT_TOLERANCE = 0.001

type Vehicle = { kind: VehicleKind; at: number; speed: number; waiting: number }

export function spawnTraffic(route: TrafficRoute, phone: boolean): Vehicle[] {
  const fleet = phone ? route.phoneFleet : route.fleet
  return fleet.map((kind, i) => ({
    kind, at: route.lane.length * (i + 0.4) / fleet.length, speed: route.speed, waiting: 0,
  }))
}

export function vehicleBodyBounds({ y, pitch }: VehiclePose, { width, length, height }: VehicleSize) {
  const tilt = height * Math.sin(pitch)
  const half = length / 2 * Math.cos(pitch)
  const lift = Math.abs(length / 2 * Math.sin(pitch))
  return {
    halfWidth: width / 2,
    rear: -half + Math.min(0, tilt),
    front: half + Math.max(0, tilt),
    bottom: y - lift,
    top: y + lift + height * Math.cos(pitch),
  }
}

function pedestrianClearance(pose: VehiclePose, size: VehicleSize, p: Pedestrian) {
  const { x, z, yaw } = pose
  const dx = p.x - x, dz = p.z - z
  const side = dx * Math.cos(yaw) - dz * Math.sin(yaw)
  const forward = dx * Math.sin(yaw) + dz * Math.cos(yaw)
  const { halfWidth, rear, front, bottom, top } = vehicleBodyBounds(pose, size)
  const horizontal = Math.hypot(
    Math.max(0, Math.abs(side) - halfWidth),
    Math.max(0, forward - front, rear - forward),
  ) - PEDESTRIAN_RADIUS
  const vertical = Math.max(bottom - p.y - PEDESTRIAN_HEIGHT, p.y - top)
  return Math.max(horizontal, vertical)
}

/** Move no farther than the clearance permits, including the corners' rotation on a bend. */
function firstContact(lane: Lane, from: number, to: number, kind: VehicleKind, people: readonly Pedestrian[]) {
  if (!people.length || to <= from) return to
  const body = VEHICLES[kind]
  const radius = Math.hypot(body.length / 2, body.width / 2, body.height)
  const origin = lanePose(lane, from)
  const reach = to - from + radius + PEDESTRIAN_RADIUS
  const nearby = people.filter((p) => (p.x - origin.x) ** 2 + (p.z - origin.z) ** 2 <= reach ** 2)
  if (!nearby.length) return to
  for (const segment of lane.segments) {
    if (segment.end <= from) continue
    if (segment.start > to) break
    const length = segment.end - segment.start
    const motion = Math.hypot(1, (segment.b.y - segment.a.y) / length) + radius * Math.abs(segment.turn) / length
    const end = Math.min(segment.end, to)
    let at = Math.max(from, segment.start)
    while (at <= end) {
      const pose = segmentPose(segment, at)
      let clearance = Infinity
      for (const p of nearby) clearance = Math.min(clearance, pedestrianClearance(pose, body, p))
      if (clearance <= CONTACT_TOLERANCE) return Math.max(from, at - CONTACT_TOLERANCE)
      at += clearance / motion
    }
  }
  return to
}

/** Advance one lane from front to back, so a stopped lead vehicle builds a queue in the same tick. */
export function stepTraffic(route: TrafficRoute, fleet: Vehicle[], people: readonly Pedestrian[]) {
  const { lane, speed } = route
  const occupiedCrossings = lane.crossings.flatMap((c) => {
    let stopLine = Infinity
    for (const p of people) {
      if (Math.abs(p.y - c.y) > 1.4) continue
      const dx = p.x - c.x, dz = p.z - c.z
      const along = dx * c.dx + dz * c.dz
      if (Math.abs(along) > 2.3 || Math.abs(dx * c.dz - dz * c.dx) > c.halfWidth + PEDESTRIAN_RADIUS) continue
      stopLine = Math.min(stopLine, c.at + Math.min(-1.1, along))
    }
    return Number.isFinite(stopLine) ? [stopLine] : []
  })
  const onLane = fleet.filter((v) => !v.waiting).sort((a, b) => b.at - a.at)
  let tail = onLane.at(-1)
  // Re-enter the same directed lane only when the entrance and its pedestrian gap are clear.
  for (const v of fleet) {
    if (!v.waiting) continue
    v.waiting = Math.max(STEP, v.waiting - STEP)
    const half = VEHICLES[v.kind].length / 2
    if (v.waiting > STEP) continue
    const pose = lanePose(lane, half)
    if (people.some((p) => pedestrianClearance(pose, VEHICLES[v.kind], p) <= 0)) continue
    if (tail && tail.at < half * 2 + VEHICLES[tail.kind].length / 2 + GAP) continue
    v.at = half
    v.speed = speed
    v.waiting = 0
    onLane.push(v)
    tail = v
  }

  let lead: Vehicle | undefined
  for (const v of onLane) {
    const { length } = VEHICLES[v.kind]
    const half = length / 2
    let stopAt = lead ? lead.at - VEHICLES[lead.kind].length / 2 - half - GAP : Infinity
    for (const stopLine of occupiedCrossings) {
      // A car already occupying the crossing clears it if its body can proceed safely.
      if (v.at + half > stopLine + CONTACT_TOLERANCE) continue
      stopAt = Math.min(stopAt, stopLine - half - 0.85)
    }
    const exit = lane.length - half
    const lookahead = Math.max(v.speed, speed) ** 2 / (2 * BRAKE) + speed * STEP
    const sweptTo = Math.min(stopAt, exit, v.at + lookahead)
    const hit = firstContact(lane, v.at, sweptTo, v.kind, people)
    if (hit < sweptTo) stopAt = hit
    const remaining = Math.max(0, stopAt - v.at)
    const target = Math.min(speed, Math.sqrt(2 * BRAKE * remaining))
    v.speed = Math.max(v.speed - BRAKE * STEP, Math.min(v.speed + ACCEL * STEP, target))
    const advance = Math.min(v.speed * STEP, remaining)
    v.at += advance
    if (advance === remaining) v.speed = 0
    if (v.at >= exit) {
      v.waiting = REENTRY
      continue
    }
    lead = v
  }
}

/** The static nav/collision grid sees the same rotated footprint as the visible sedan. */
export function parkedColliders(cars: readonly ParkedCar[]): AABB[] {
  const { length, width, height } = VEHICLES.car
  return cars.flatMap(({ x, y, z, yaw }) => {
    const s = Math.sin(yaw), c = Math.cos(yaw)
    const corner = (side: number, along: number): Pt => [x + c * side + s * along, z - s * side + c * along]
    const a = width / 2, b = length / 2
    return footprintColliders([corner(-a, -b), corner(a, -b), corner(a, b), corner(-a, b)], y, y + height)
  })
}
