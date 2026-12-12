import { describe, expect, it, vi } from 'vitest'
import { active, getDistrict } from '../../districts/active'
import { approach, findPath } from '../../nav'
import { standPoint, placesOn, touches } from '../../sit/places'
import '../joochiat'
import '../tiongbahru'

vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))

describe.each(['joochiat', 'tiongbahru'] as const)('%s streets', (id) => {
  const district = getDistrict(id)
  const { arrival, spawn, portal, landmarks, seats, colliders } = district
  it('routes from the portal to each named place without moving its map pin', () => {
    active.def = district
    for (const { x, z } of [portal, spawn, ...landmarks]) {
      expect(approach(id, x, z)).toEqual([x, z])
      const last = findPath(arrival.x, arrival.z, x, z)?.at(-1)
      expect(last).toBeDefined()
      expect(Math.hypot(last![0] - x, last![1] - z)).toBeLessThan(0.55)
    }
  })
  it('leaves a usable standing place for every stool and bench seat', () => {
    for (const seat of seats!.flatMap(placesOn)) {
      expect(touches(colliders, seat.x, seat.z, 0)).toBe(true)
      expect(standPoint(seat, colliders)).not.toBeNull()
    }
  })
})

it('keeps the signed market entrance open across both stall rows and its support columns solid', () => {
  const { colliders } = getDistrict('tiongbahru')
  for (let x = -5; x >= -31; x -= 0.25) expect(touches(colliders, x, -30)).toBe(false)
  expect(touches(colliders, -7.4, -27)).toBe(true)
  expect(touches(colliders, -12, -20)).toBe(true)
})

it('changes footfalls from Koon Seng Road to paving, lawn and the park surround path', () => {
  const { surface } = getDistrict('joochiat')
  expect(surface(0, -47)).toBe('asphalt')
  expect(surface(-7, -47)).toBe('pavers')
  expect(surface(-13, -47)).toBe('grass')
  expect(surface(-25, -47)).toBe('pavers')
})
