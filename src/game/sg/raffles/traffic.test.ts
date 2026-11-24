import { describe, expect, it, vi } from 'vitest'
import { Vector3 } from 'three'
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import '.'
import { WALK_RECT } from '../../../../shared/net/config'
import { activateDistrict, getDistrict } from '../../districts/active'
import { findPath } from '../../nav'
import { nearbyColliderIds, resolveCircle } from '../../player/collision'
import { lanePose } from '../../traffic/lanes'
import { VEHICLES } from '../../traffic/simulation'
import { rafflesTraffic } from './traffic'

describe('Raffles traffic', () => {
  const district = getDistrict('raffles')
  it('runs Battery and Market traffic through Chulia to the edge of the walk window', () => {
    for (const { lane } of rafflesTraffic.routes) {
      expect(lane.length).toBeGreaterThan(45)
      const end = lanePose(lane, lane.length)
      const rect = WALK_RECT.raffles
      expect(Math.min(end.x - rect.minX, end.z - rect.minZ)).toBeCloseTo(0)
    }
    expect(rafflesTraffic.routes[0].lane.crossings.some(({ id }) => id === 6211094306)).toBe(true)
  })

  it('keeps the whole vehicle clear of fixed objects at the turns and exits', () => {
    for (const { lane, fleet } of rafflesTraffic.routes) {
      const { width, length, height } = fleet.includes('bus') ? VEHICLES.bus : VEHICLES.car
      for (let at = 0; at <= lane.length + 0.5; at += 0.5) {
        const { x, y, z, yaw } = lanePose(lane, at)
        for (const f of [-length / 2, 0, length / 2]) for (const r of [-width / 2, 0, width / 2]) {
          const px = x + Math.sin(yaw) * f + Math.cos(yaw) * r
          const pz = z + Math.cos(yaw) * f - Math.sin(yaw) * r
          const hit = nearbyColliderIds(district.colliders, px, pz).some((i) => {
            const { min, max } = district.colliders[i]
            return px > min[0] && px < max[0] && pz > min[2] && pz < max[2] &&
              y + 0.25 < max[1] && y + height > min[1]
          })
          expect(hit, `${lane.id} at ${at} m`).toBe(false)
        }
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
