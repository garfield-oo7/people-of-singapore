import { beforeEach, describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
import type * as THREE from 'three'
import { rafflesCore } from '../../../shared/net/boatQuay'
import { WALK_RECT } from '@shared/net/config'
import '../districts'
import { active, getDistrict } from '../districts/active'
import type { DistrictId } from '../districts/registry'
import { approach, findPath, reachable, routeTo } from '../nav'
import { pinsOf, targetOf } from '../map/model'
import { placesOf } from '../sg/places'
import { bodies } from '../people/bodies'
import { useGame } from '../store'
import { goTo, walkable } from './goTo'
import type { MapPlace } from './target'

// Where WALK TO / GO takes you: places you can walk to start the fly-over here, places you can't are
// refused with a toast, and anyone or anything in another district goes by way of the portal.

const at = (district: DistrictId, x: number, z: number, name = 'Somewhere'): MapPlace => ({ id: `test:${name}`, district, name, kind: 'landmark', x, z, rank: 5 })

const raffles = getDistrict('raffles')
const blocked = (x: number, z: number) => raffles.colliders.some((b) => b.min[1] < 1.6 && b.max[1] > 0.3 && x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2])

/** The middle of Raffles Place's biggest building: a shop or office the map could name. */
const tower = (() => {
  const area = (b: (typeof raffles.colliders)[number]) => (b.max[0] - b.min[0]) * (b.max[2] - b.min[2])
  const b = raffles.colliders
    .filter((c) => c.min[1] < 0.3 && c.max[1] > 1.6 && c.min[0] > rafflesCore.minX && c.max[0] < rafflesCore.maxX && c.min[2] > rafflesCore.minZ && c.max[2] < rafflesCore.maxZ)
    .sort((p, q) => area(q) - area(p))[0]
  return at('raffles', (b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2, 'Tower Lobby Cafe')
})()

beforeEach(() => {
  active.def = raffles
  bodies.clear()
  useGame.setState({ district: 'raffles', trip: null, trackStage: null, toast: null })
})

describe('walkable', () => {
  it('takes you right to a place in the open', () => {
    const p = at('raffles', raffles.spawn.x, raffles.spawn.z)
    expect(walkable(p)).toBe(true)
    expect(approach('raffles', p.x, p.z)).toEqual([p.x, p.z])
  })

  it('takes you to the pavement outside a place inside a building', () => {
    expect(blocked(tower.x, tower.z)).toBe(true)
    expect(walkable(tower)).toBe(true)
    const [x, z] = approach('raffles', tower.x, tower.z)!
    expect(blocked(x, z)).toBe(false)
    expect(Math.hypot(x - tower.x, z - tower.z)).toBeLessThanOrEqual(30)
  })

  it('offers the expanded Raffles Market Street corner through the map and travel controller', () => {
    const [x, z] = raffles.spots['raffles-market-corner'].slots[0]
    const place = at('raffles', x, z, 'Malacca corner')
    const pin = pinsOf([place], raffles.portal, WALK_RECT.raffles, walkable)[1]
    expect(reachable('raffles', x, z)).toBe(true)
    expect(targetOf(pin)).toEqual({ kind: 'place', place })
    const stop = approach('raffles', x, z)!
    expect(findPath(raffles.spawn.x, raffles.spawn.z, ...stop)).not.toBeNull()
  })

  it('keeps all three Duxton Hill places on the map without a walk-to across the terrace backs', () => {
    const tp = getDistrict('tanjongpagar')
    const names = ['Sago house', '10 Design', 'Casa Latteria']
    const places = placesOf(tp.id).filter(p => names.includes(p.name))
    const pins = pinsOf(places, tp.portal, WALK_RECT[tp.id], walkable).filter(pin => pin.place)
    expect(pins.map(pin => pin.label).sort()).toEqual([...names].sort())
    for (const pin of pins) {
      expect(reachable(tp.id, pin.x, pin.z), pin.label).toBe(false)
      expect(approach(tp.id, pin.x, pin.z), pin.label).toBeNull()
      expect(pin.walkable, pin.label).toBe(false)
      expect(targetOf(pin), pin.label).toBeNull()
      goTo({ kind: 'place', place: pin.place! })
      expect(useGame.getState().trip, pin.label).toBeNull()
    }
  })

  it('refuses places outside the walkable window and in districts that are not built', () => {
    const w = WALK_RECT.raffles
    expect(walkable(at('raffles', w.maxX + 3, (w.minZ + w.maxZ) / 2))).toBe(false)
    expect(walkable(at('raffles', (w.minX + w.maxX) / 2, w.minZ - 0.5))).toBe(false)
    expect(walkable(at('onenorth', 0, 0))).toBe(false)
  })

  it('judges a place in the other district against that district, not the one you are in', () => {
    const tp = getDistrict('tanjongpagar')
    const p = at('tanjongpagar', tp.arrival.x, tp.arrival.z)
    expect(walkable(p)).toBe(true)
    expect(walkable(at('tanjongpagar', WALK_RECT.tanjongpagar.maxX + 1, tp.arrival.z))).toBe(false)
  })
})

describe('routing', () => {
  it('finds a way from the spawn to the door of a place inside a building', () => {
    const [x, z] = approach('raffles', tower.x, tower.z)!
    const path = findPath(raffles.spawn.x, raffles.spawn.z, x, z)
    expect(path).not.toBeNull()
    const [ex, ez] = path!.at(-1)!
    expect(Math.hypot(ex - x, ez - z)).toBeLessThan(1.5)
  })
})

describe('routeTo', () => {
  it('ends on someone standing against a wall, not on the open cell nearest them', () => {
    // just outside the tower's west wall: inside the grid's inflated margin, so no open cell is there
    const c = raffles.colliders.find((b) => tower.x > b.min[0] && tower.x < b.max[0] && tower.z > b.min[2] && tower.z < b.max[2])!
    const [tx, tz] = [c.min[0] - 0.35, tower.z]
    expect(blocked(tx, tz)).toBe(false)
    const path = routeTo(raffles.spawn.x, raffles.spawn.z, tx, tz)
    expect(path.at(-1)).toEqual([tx, tz])
    // and the step before it is a reachable open cell close by
    const [px, pz] = path.at(-2)!
    expect(Math.hypot(px - tx, pz - tz)).toBeLessThan(3)
  })

  it('heads straight for a target there is no way to', () => {
    expect(routeTo(raffles.spawn.x, raffles.spawn.z, tower.x, tower.z).at(-1)).toEqual([tower.x, tower.z])
  })
})

describe('goTo', () => {
  it('starts the fly-over to a place you can walk to', () => {
    const p = at('raffles', raffles.spawn.x + 4, raffles.spawn.z, 'Raffles Place Park')
    goTo({ kind: 'place', place: p })
    const g = useGame.getState()
    expect(g.trip).toEqual({ target: { kind: 'place', place: p }, via: null })
    expect(g.trackStage).toBe('fly')
  })

  it('refuses a place outside the district with a toast, and starts nothing', () => {
    goTo({ kind: 'place', place: at('raffles', 200, 0, 'Marina Bay Sands') })
    const g = useGame.getState()
    expect(g.trip).toBeNull()
    expect(g.trackStage).toBeNull()
    expect(g.toast?.tone).toBe('bad')
    expect(g.toast?.msg).toContain('MARINA BAY SANDS')
  })

  it('goes by way of the portal to a place in the other district', () => {
    const tp = getDistrict('tanjongpagar')
    goTo({ kind: 'place', place: at('tanjongpagar', tp.arrival.x, tp.arrival.z) })
    expect(useGame.getState().trip?.via).toBe('tanjongpagar')
  })

  it('goes by way of the portal to someone who lives in the other district and is not here', () => {
    goTo({ kind: 'person', id: 'weiling' }) // Tan Wei Ling, Tanjong Pagar
    expect(useGame.getState().trip).toEqual({ target: { kind: 'person', id: 'weiling' }, via: 'tanjongpagar' })
  })

  it('walks straight to them when they are in this district, wherever they live', () => {
    bodies.set('weiling', { x: 1, y: 0, z: 2 } as THREE.Vector3)
    goTo({ kind: 'person', id: 'weiling' })
    expect(useGame.getState().trip?.via).toBeNull()
  })

  it('walks to the portal itself without going through it', () => {
    goTo({ kind: 'portal' })
    expect(useGame.getState().trip).toEqual({ target: { kind: 'portal' }, via: null })
  })

  it('remembers a district selected on the map for the portal crossing', () => {
    goTo({ kind: 'portal', to: 'sentosa' })
    expect(useGame.getState().trip?.via).toBe('sentosa')
    goTo({ kind: 'portal', to: 'onenorth' })
    expect(useGame.getState().trip?.via).toBeNull()
  })
})

it('leads a player standing on the sloped edge of the UOB approach back to the park', () => {
  const path = findPath(-96.08, -92.9, raffles.spawn.x, raffles.spawn.z)
  expect(path).not.toBeNull()
  expect(path!.length).toBeGreaterThan(2)
})

it('routes from the park to the public entrance of each named quay stop', () => {
  const places = placesOf('raffles')
  for (const name of ['28 Boat Quay', 'Harry’s', 'The Penny Black', 'UOB Plaza', 'Bird']) {
    const place = places.find(p => p.name === name)!
    const door = approach('raffles', place.x, place.z)
    expect(door, name).not.toBeNull()
    expect(findPath(raffles.spawn.x, raffles.spawn.z, ...door!), name).not.toBeNull()
  }
})
