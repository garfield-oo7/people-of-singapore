import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { active, type DistrictDef } from '../districts/active'
import { isSeated, isSitting, leaveSeat, pressSit, sitStep } from './me'
import type { Seat } from './seat'

// A walk-to trip started while you sit stands you up when its walk begins, whatever is open on screen
// (Find, the map, a profile): otherwise you stay on the seat under HEADING TO for good.

const bench: Seat = { x: 10, z: 5, h: 0.45, yaw: 0, w: 0.6 }
const benchDistrict = { id: 'raffles', seats: [bench], colliders: [] } as unknown as DistrictDef
const frame = (play: boolean, up = false) => sitStep(10, 5.8, 0, 0.05, play, up)

describe('standing up for a trip', () => {
  beforeEach(() => {
    active.def = benchDistrict
    pressSit()
    for (let i = 0; i < 20; i++) frame(true)
    expect(isSeated()).toBe(true)
  })
  afterEach(() => leaveSeat())

  it('gets you up even when a menu holds play back on the frame the walk starts', () => {
    frame(false, true)
    for (let i = 0; i < 20; i++) frame(false)
    expect(isSitting()).toBe(false)
  })

  it('finishes getting up when the walk lasts a single frame', () => {
    frame(true, true)
    for (let i = 0; i < 20; i++) frame(true)
    expect(isSitting()).toBe(false)
  })

  it('keeps you seated while play is held back and nothing asks you up', () => {
    for (let i = 0; i < 20; i++) frame(false)
    expect(isSeated()).toBe(true)
  })
})

describe('standing up on the approach side', () => {
  beforeEach(() => { active.def = benchDistrict })
  afterEach(() => leaveSeat())

  it.each([
    { z: 6, sitFor: 12 },
    { z: 4, sitFor: 12 },
    { z: 4, sitFor: 3 },
  ])('returns to z=$z after sitting for $sitFor frames', ({ z, sitFor }) => {
    const x = 10.24
    let position = { x, z }
    const tick = () => {
      position = sitStep(position.x, position.z, 0, 0.05, true, false) ?? position
    }

    pressSit()
    for (let i = 0; i < sitFor; i++) tick()
    expect(isSitting()).toBe(true)

    pressSit()
    for (let i = 0; i < 12; i++) tick()
    expect(isSitting()).toBe(false)
    expect(position.z).toBeCloseTo(z)
    expect(position.x).toBeCloseTo(x)
  })
})
