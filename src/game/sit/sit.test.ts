import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { active, type DistrictDef } from '../districts/active'
import { bodies } from '../people/bodies'
import { claim, isFree, nearestFree, placeAt, placesIn, release } from './occupancy'
import { placesOn, seatBlocks, standPoint, touches } from './places'
import type { Seat } from './seat'

const bench: Seat = { x: 10, z: 5, h: 0.45, yaw: 0, w: 2.1 } // faces +Z, runs along X

describe('places on a seat', () => {
  it('seats floor(w / 0.6) people side by side, 0.6 m apart, centred on the seat', () => {
    expect(placesOn({ ...bench, w: 0.59 })).toHaveLength(0)
    expect(placesOn({ ...bench, w: 0.6 })).toHaveLength(1)
    expect(placesOn({ ...bench, w: 1.79 })).toHaveLength(2)
    const three = placesOn(bench)
    expect(three.map((p) => +p.x.toFixed(3))).toEqual([9.4, 10, 10.6])
    expect(three.every((p) => p.z === 5 && p.h === 0.45 && p.yaw === 0)).toBe(true)
  })

  it('lines the places up across the way the seat faces', () => {
    const turned = placesOn({ ...bench, yaw: Math.PI / 2, w: 1.2 }) // faces +X, so it runs along Z
    expect(turned.map((p) => +p.x.toFixed(3))).toEqual([10, 10])
    expect(turned.map((p) => +p.z.toFixed(3)).sort()).toEqual([4.7, 5.3])
  })
})

describe('seat blocks', () => {
  const ground = () => 0.1
  it('makes every place solid to walk into, even a low seat', () => {
    const blocks = seatBlocks([{ ...bench, h: 0.2 }], ground)
    for (const p of placesOn(bench)) expect(touches(blocks, p.x, p.z, 0)).toBe(true)
    // walking ignores anything under 0.3 m: the block still rises above that
    expect(Math.min(...blocks.map((b) => b.max[1]))).toBeGreaterThan(0.1 + 0.3)
  })

  it('leaves the ground in front of the seat open', () => {
    expect(touches(seatBlocks([bench], ground), 10, 5.7)).toBe(false)
  })
})

describe('where you stand up to', () => {
  const [p] = placesOn({ ...bench, w: 0.6 })
  const box = (x: number, z: number, r: number) => ({ min: [x - r, 0, z - r] as [number, number, number], max: [x + r, 1, z + r] as [number, number, number] })

  it('is in front of the seat when that is open', () => {
    const [x, z] = standPoint(p, [])!
    expect(x).toBeCloseTo(10)
    expect(z).toBeGreaterThan(5.6)
  })

  it('is behind a stool whose front is its table, beside it when a wall is behind too, and nowhere when walled in', () => {
    const table = box(10, 5.9, 0.4)
    const [, zb] = standPoint(p, [table])!
    expect(zb).toBeLessThan(4.4)
    const wall = box(10, 3.9, 0.4)
    const [xs, zs] = standPoint(p, [table, wall])!
    expect(Math.abs(xs - 10)).toBeGreaterThan(0.6)
    expect(zs).toBeCloseTo(5)
    expect(standPoint(p, [table, wall, box(9.1, 5, 0.3), box(10.9, 5, 0.3)])).toBeNull()
  })
})

describe('who sits where', () => {
  const def = { id: 'raffles', seats: [bench], colliders: [] } as unknown as DistrictDef
  const me = Symbol('me')
  const resident = {}
  afterEach(() => {
    release(me)
    release(resident)
    bodies.clear()
  })

  it('offers the nearest free place within reach, and nothing out of reach', () => {
    active.def = def
    expect(nearestFree(9.3, 5.8, 1.4, me)?.place.x).toBeCloseTo(9.4)
    expect(nearestFree(10, 9, 1.4, me)).toBeNull()
  })

  it('does not offer a place someone else claimed, but keeps offering it to whoever holds it', () => {
    active.def = def
    const [left, middle] = placesIn(def)
    claim(left, resident)
    expect(isFree(left, me)).toBe(false)
    expect(isFree(left, resident)).toBe(true)
    expect(nearestFree(9.3, 5.8, 1.4, me)?.place).toBe(middle)
    release(resident)
    expect(isFree(left, me)).toBe(true)
  })

  it('does not offer a place a live member is sitting on', () => {
    active.def = def
    const [left, middle] = placesIn(def)
    bodies.set('member', new THREE.Vector3(left.x, 0.1, left.z))
    expect(isFree(left, me)).toBe(false)
    expect(nearestFree(9.3, 5.8, 1.4, me)?.place).toBe(middle)
  })

  it('finds the place a live member sits on from their position', () => {
    active.def = def
    const [, middle] = placesIn(def)
    expect(placeAt(middle.x + 0.004, middle.z - 0.004)).toBe(middle)
    expect(placeAt(middle.x + 0.3, middle.z)).toBeNull()
  })
})
