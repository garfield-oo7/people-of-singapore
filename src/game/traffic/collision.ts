import { VEHICLES, vehicleBodyBounds, type Pedestrian, type VehicleKind, type VehiclePose } from './simulation'

export type MovingVehicleBody = { kind: VehicleKind; pose: VehiclePose }

let activeBodies: readonly MovingVehicleBody[] = []

export function registerMovingVehicleBodies(bodies: readonly MovingVehicleBody[]) {
  activeBodies = bodies
  return () => {
    if (activeBodies === bodies) activeBodies = []
  }
}

export function resolveMovingVehicles(pos: Pedestrian, radius: number) {
  for (const { kind, pose } of activeBodies) {
    const size = VEHICLES[kind]
    const dx = pos.x - pose.x
    const dz = pos.z - pose.z
    const reach = size.length / 2 + size.width / 2 + size.height + radius
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue

    const { halfWidth, rear, front, bottom, top } = vehicleBodyBounds(pose, size)
    if (bottom > pos.y + 1.6 || top < pos.y + 0.3) continue

    const c = Math.cos(pose.yaw)
    const s = Math.sin(pose.yaw)
    const side = dx * c - dz * s
    const along = dx * s + dz * c
    let pushSide = side - Math.min(halfWidth, Math.max(-halfWidth, side))
    let pushAlong = along - Math.min(front, Math.max(rear, along))
    const distance = Math.hypot(pushSide, pushAlong)
    if (distance >= radius) continue
    if (distance > 0) {
      const scale = (radius - distance) / distance
      pushSide *= scale
      pushAlong *= scale
    } else {
      const sideDepth = halfWidth - Math.abs(side)
      const rearDepth = along - rear
      const frontDepth = front - along
      if (sideDepth <= Math.min(rearDepth, frontDepth)) pushSide = (side < 0 ? -1 : 1) * (sideDepth + radius)
      else pushAlong = rearDepth < frontDepth ? -rearDepth - radius : frontDepth + radius
    }
    pos.x += pushSide * c + pushAlong * s
    pos.z += -pushSide * s + pushAlong * c
  }
}
