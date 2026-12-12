import { describe, expect, it, vi } from 'vitest'
import { Vector3 } from 'three'
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import '.'
import { inWalk, WALK_RECT } from '../../../../shared/net/config'
import { activateDistrict, getDistrict } from '../../districts/active'
import { findPath } from '../../nav'
import { nearbyColliderIds, resolveCircle } from '../../player/collision'
import { lanePose } from '../../traffic/lanes'
import { VEHICLES } from '../../traffic/simulation'
import type { AABB } from '../../layout'
import { insidePoly } from '../field'
import type { Pt } from '../osm'
import { surface } from './layout'
import { RAFFLES_OSM } from './osm.generated'
import { streetLamps } from './streets'
import { rafflesTraffic } from './traffic'

function overlapsBody(box: AABB, pose: ReturnType<typeof lanePose>, body: typeof VEHICLES.car) {
  const { min, max } = box
  if (pose.y >= max[1] || pose.y + body.height <= min[1]) return false
  const x = (max[0] + min[0]) / 2 - pose.x, z = (max[2] + min[2]) / 2 - pose.z
  const hx = (max[0] - min[0]) / 2, hz = (max[2] - min[2]) / 2
  const s = Math.sin(pose.yaw), c = Math.cos(pose.yaw)
  const a = body.width / 2, b = body.length / 2
  return Math.abs(x) < hx + a * Math.abs(c) + b * Math.abs(s)
    && Math.abs(z) < hz + a * Math.abs(s) + b * Math.abs(c)
    && Math.abs(x * c - z * s) < a + hx * Math.abs(c) + hz * Math.abs(s)
    && Math.abs(x * s + z * c) < b + hx * Math.abs(s) + hz * Math.abs(c)
}

const buildings = RAFFLES_OSM.buildings.filter(({ height, minHeight }) => height >= 4 && minHeight === 0)
  .map(({ poly }) => ({
    poly,
    minX: Math.min(...poly.map(([x]) => x)), maxX: Math.max(...poly.map(([x]) => x)),
    minZ: Math.min(...poly.map(([, z]) => z)), maxZ: Math.max(...poly.map(([, z]) => z)),
  }))

function crossesBuilding([x, z]: Pt, [toX, toZ]: Pt, building: (typeof buildings)[number]) {
  if (Math.max(x, toX) < building.minX || Math.min(x, toX) > building.maxX ||
      Math.max(z, toZ) < building.minZ || Math.min(z, toZ) > building.maxZ) return false
  const dx = toX - x, dz = toZ - z
  const { poly } = building
  return poly.some(([ax, az], i) => {
    const [bx, bz] = poly[(i + 1) % poly.length]
    const ex = bx - ax, ez = bz - az
    const det = dx * ez - dz * ex
    if (Math.abs(det) < 1e-8) return false
    const t = ((ax - x) * ez - (az - z) * ex) / det
    const u = ((ax - x) * dz - (az - z) * dx) / det
    return t > 0.002 && t < 0.998 && u >= 0 && u <= 1
  })
}

describe('Raffles traffic', () => {
  const district = getDistrict('raffles')
  it('places the whole vehicle beyond the walk window before entering or leaving', () => {
    const { minX, maxX, minZ, maxZ } = WALK_RECT.raffles
    expect(rafflesTraffic.movingEnabled).toBe(true)
    for (const { lane, fleet } of rafflesTraffic.routes) {
      const { length } = fleet.includes('bus') ? VEHICLES.bus : VEHICLES.car
      for (const at of [length / 2, lane.length - length / 2]) {
        const { x, z } = lanePose(lane, at)
        expect(Math.hypot(Math.max(minX - x, x - maxX, 0), Math.max(minZ - z, z - maxZ, 0))).toBeGreaterThan(length / 2 + 10)
      }
      expect(lane.crossings.some(({ id }) => id === 6211094306)).toBe(true)
    }
  })

  it('hides the entry and exit bodies behind buildings from street-level viewpoints', () => {
    const { minX, maxX, minZ, maxZ } = WALK_RECT.raffles
    const viewpoints: Pt[] = []
    for (let x = minX - 4; x <= maxX + 4; x += 4) for (let z = minZ - 4; z <= maxZ + 4; z += 4) {
      if (!inWalk('raffles',x,z,4)) continue
      if (!buildings.some(b => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && insidePoly(x, z, b.poly))) {
        viewpoints.push([x, z])
      }
    }
    for (const { lane, fleet } of rafflesTraffic.routes) for (const kind of new Set(fleet)) {
      const { width, length } = VEHICLES[kind]
      for (const at of [length / 2, lane.length - length / 2]) {
        const { x, z, yaw } = lanePose(lane, at)
        const s = Math.sin(yaw), c = Math.cos(yaw)
        for (const side of [-width / 2, width / 2]) for (const end of [-length / 2, length / 2]) {
          const corner: Pt = [x + side * c + end * s, z - side * s + end * c]
          const visibleFrom = viewpoints.find(from => !buildings.some(building => crossesBuilding(from, corner, building)))
          expect(visibleFrom, `${lane.id} ${kind} at ${at.toFixed(1)}, corner ${corner}`).toBeUndefined()
        }
      }
    }
  })

  it('keeps the whole vehicle clear of fixed objects at the turns and exits', () => {
    const posts = streetLamps.map(([x, z]): AABB => ({
      min: [x - 0.1, 0.13, z - 0.1], max: [x + 0.1, 7, z + 0.1],
    }))
    for (const [x, z] of streetLamps.slice(-3)) expect(surface(x, z), `lamp at ${x},${z}`).not.toBe('asphalt')
    for (const { lane, fleet } of rafflesTraffic.routes) {
      const body = fleet.includes('bus') ? VEHICLES.bus : VEHICLES.car
      for (let at = body.length / 2; at <= lane.length - body.length / 2; at += 0.1) {
        const pose = lanePose(lane, at)
        const id = nearbyColliderIds(district.colliders, pose.x, pose.z).find(i => overlapsBody(district.colliders[i], pose, body))
        expect(id, `${lane.id} at ${at.toFixed(1)} m near ${pose.x.toFixed(2)},${pose.z.toFixed(2)}`).toBeUndefined()
        expect(posts.find(box => overlapsBody(box, pose, body)), `rendered lamps on ${lane.id} at ${at.toFixed(1)} m`).toBeUndefined()
      }
    }
  })

  it('blocks the parked car footprint while preserving paths from spawn to every hangout', () => {
    activateDistrict('raffles')
    for (const { x, y, z } of rafflesTraffic.parked) {
      const p = new Vector3(x, y, z)
      resolveCircle(p, 0.35)
      expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(1)
    }
    for (const [id, spot] of Object.entries(district.spots)) {
      for (const [x, z] of spot.slots) {
        const end = findPath(district.spawn.x, district.spawn.z, x, z)?.at(-1)
        expect(end && Math.hypot(end[0] - x, end[1] - z), id).toBeLessThan(1.6)
      }
    }
  })
})
