import { rafflesCore, quayDestination } from './boatQuay'
import { describe, expect, it } from 'vitest'
import { inWalk, ROOM_DISTRICTS, RUN, SPEED_TOL, WALK_RECT } from './config'
import { checkMove, firstMove } from './validate'

const D = 'tanjongpagar'
const start = () => firstMove(D, 0, 0, 0)!

describe('movement check', () => {
  it('allows running at full speed, tick after tick', () => {
    let s = start()
    for (let i = 1; i <= 60; i++) { // 6 s of running stays inside the district
      s = checkMove(D, s, (RUN * i) / 10, 0, i * 100)!
      expect(s).not.toBeNull()
    }
  })

  it('allows a lag burst: three moves arriving at once', () => {
    let s = checkMove(D, start(), 0.68, 0, 100)!
    s = checkMove(D, s, 1.36, 0, 400)! // 300 ms gap
    s = checkMove(D, s, 2.04, 0, 401)!
    expect(checkMove(D, s, 2.72, 0, 402)).not.toBeNull()
  })

  it('refuses a teleport', () => {
    expect(checkMove(D, start(), 20, 0, 100)).toBeNull()
  })

  it('caps a flood of small steps to the tolerated speed', () => {
    let s = start()
    let t = 0
    let travelled = 0
    // 30 messages a second for 10 s, each trying 1 m
    for (let i = 0; i < 300; i++) {
      t += 1000 / 30
      const next = checkMove(D, s, s.x + 1, 0, t)
      if (next) {
        s = next
        travelled += 1
      }
    }
    expect(travelled).toBeLessThanOrEqual(RUN * SPEED_TOL * 10 + 6)
  })

  it('checks each district against its own bounds', () => {
    const x = (WALK_RECT.raffles.maxX + WALK_RECT.tanjongpagar.maxX) / 2
    expect(firstMove('tanjongpagar', x, 0, 0)).not.toBeNull()
    expect(firstMove('raffles', x, 0, 0)).toBeNull()
    expect(firstMove('raffles', -125, 47, 0)).not.toBeNull()
    expect(firstMove('tanjongpagar', -125, 47, 0)).toBeNull()
  })

  it('refuses positions outside the district', () => {
    const b = WALK_RECT[D].maxX
    expect(firstMove(D, b + 1, 0, 0)).toBeNull()
    expect(checkMove(D, firstMove(D, b - 0.1, 0, 0)!, b + 0.5, 0, 100)).toBeNull()
    expect(firstMove(D, NaN, 0, 0)).toBeNull()
  })

  it('uses each side of the walkable window, which need not be centred on spawn', () => {
    for (const d of ROOM_DISTRICTS) {
      const r = d === 'raffles' ? rafflesCore : WALK_RECT[d]
      const mx = (r.minX + r.maxX) / 2
      const mz = (r.minZ + r.maxZ) / 2
      for (const [x, z] of [[r.minX, mz], [r.maxX, mz], [mx, r.minZ], [mx, r.maxZ]] as const) {
        expect(inWalk(d, x, z)).toBe(true)
        expect(firstMove(d, x, z, 0)).not.toBeNull()
      }
      for (const [x, z] of [[r.minX - 0.1, mz], [r.maxX + 0.1, mz], [mx, r.minZ - 0.1], [mx, r.maxZ + 0.1]] as const) {
        expect(inWalk(d, x, z)).toBe(false)
        expect(firstMove(d, x, z, 0)).toBeNull()
        expect(inWalk(d, x, z, 0.2)).toBe(true)
      }
    }
  })
})

it('allows a reconnect on the quay and rejects the lobby, piers, river and side streets', () => {
  for (const [x,z] of [quayDestination,[-112,-120],[-120.4,-161.76]]) {
    expect(firstMove('raffles',x,z,0)).not.toBeNull()
  }
  for (const [x,z] of [[-99,-125],[-118,-122],[-130,-190],[-145,-145]]) {
    expect(firstMove('raffles',x,z,0)).toBeNull()
  }
})

it('accepts the centimetre encoding of a standing position on the quay edge', () => {
  expect(inWalk('raffles', -83.0362, -164.80836)).toBe(true)
  expect(firstMove('raffles', -83.04, -164.81, 0)).not.toBeNull()
})
