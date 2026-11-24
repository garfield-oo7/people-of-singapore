import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import '../districts'
import { getDistrict } from '../districts/active'
import { sceneDistrict } from '../districts/registry'
import { getPeople } from './directory'

describe('the sample cast', () => {
  const people = getPeople()

  it('is in the scene', () => {
    expect(people.length).toBeGreaterThan(0)
    expect(people.every((p) => p.sample)).toBe(true)
  })

  it('starts on foot, clear of every wall, in their own district', () => {
    for (const p of people) {
      const d = getDistrict(sceneDistrict(p))
      const { x, z } = p.spot
      const blocked = d.colliders.some((b) => b.min[1] < 1.6 && b.max[1] > 0.3 && x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2])
      expect({ id: p.id, blocked, asphalt: d.surface(x, z) === 'asphalt' }).toEqual({ id: p.id, blocked: false, asphalt: false })
    }
  })

  it('keeps the two Merlion visitors’ stated home areas', () => {
    expect(people.filter(p => p.visiting === 'marinabay').map(p => p.location).sort()).toEqual(['Kampong Glam', 'Katong'])
    for (const home of ['Tanjong Pagar', 'Raffles Place']) expect(people.filter(p => p.location === home)).toHaveLength(4)
  })

  it('never stacks two people on one slot', () => {
    const at = people.map((p) => `${sceneDistrict(p)} ${p.spot.x.toFixed(2)} ${p.spot.z.toFixed(2)}`)
    expect(new Set(at).size).toBe(at.length)
  })
})
