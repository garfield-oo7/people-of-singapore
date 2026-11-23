import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import { active, getDistrict } from '../../districts/active'
import { findPath } from '../../nav'
import { resolveCircle } from '../../player/collision'
import { TP_ID } from '.'
import { HEROES, KOPITIAM, SHOPHOUSES, TP_BOUNDS } from './layout'

const tp = getDistrict(TP_ID)
active.def = tp

const blocked = (x: number, z: number) => tp.colliders.some((b) => b.min[1] < 1.6 && b.max[1] > 0.3 && x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2])

describe('Tanjong Pagar', () => {
  it('builds its shophouse rows from the map', () => {
    expect(SHOPHOUSES.length).toBeGreaterThan(300)
    expect(HEROES.length).toBeGreaterThan(30)
  })

  it('starts you on the pavement, clear of every wall', () => {
    const { x, z } = tp.spawn
    expect(tp.surface(x, z)).not.toBe('asphalt')
    expect(blocked(x, z)).toBe(false)
  })

  it('keeps you out of the buildings but lets you walk the five-foot way', () => {
    const f = HEROES.find((h) => h.out[0] > 0.5 && h.width > 3 && h !== KOPITIAM)!
    const at = (u: number, d: number) => [f.o[0] + f.ux[0] * u - f.out[0] * d, f.o[1] + f.ux[1] * u - f.out[1] * d] as const
    const [ix, iz] = at(f.width / 2, f.depth - 2)
    expect(blocked(ix, iz)).toBe(true)
    const [ax, az] = at(f.width / 2, 1.0)
    expect(blocked(ax, az)).toBe(false)
    expect(tp.surface(ax, az)).toBe('kota')
  })

  it('can walk from the spawn to every hangout spot', () => {
    expect(Object.keys(tp.spots).length).toBeGreaterThanOrEqual(4)
    for (const [id, spot] of Object.entries(tp.spots))
      for (const [x, z] of spot.slots) {
        expect(Math.abs(x) < TP_BOUNDS && Math.abs(z) < TP_BOUNDS, id).toBe(true)
        expect(findPath(tp.spawn.x, tp.spawn.z, x, z), `${id} ${x.toFixed(1)},${z.toFixed(1)}`).not.toBeNull()
      }
  })

  it('pushes a walker out of a wall', () => {
    const f = HEROES.find((h) => h !== KOPITIAM && h.depth > 8)!
    // just inside the shopfront, behind the five-foot way
    const p = { x: f.o[0] - f.out[0] * 2.4 + f.ux[0] * (f.width / 2), y: 0.15, z: f.o[1] - f.out[1] * 2.4 + f.ux[1] * (f.width / 2) }
    const v = { ...p, set() {} } as unknown as import('three').Vector3
    resolveCircle(v, 0.35)
    expect(Math.hypot(v.x - p.x, v.z - p.z)).toBeGreaterThan(0.5)
  })

  it('stays within a phone collider budget', () => {
    expect(tp.colliders.length).toBeLessThan(900)
  })
})
