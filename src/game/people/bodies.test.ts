import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BODY_R, PLAYER_R, bodies, player, resolveBodies, resolveResidentBodies } from './bodies'

const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z)

afterEach(() => {
  bodies.clear()
  player.pos = null
})

describe('resolveResidentBodies', () => {
  it('walks two residents on the same spot apart in opposite directions, the same way every time', () => {
    const a = new THREE.Vector3(4, 0, 2)
    const b = new THREE.Vector3(4, 0, 2)
    bodies.set('marcus', a)
    bodies.set('wei', b)
    resolveResidentBodies('marcus', a, 0.05)
    const first = a.clone()
    expect(flat(a, b)).toBeCloseTo(0.05)

    for (let i = 0; i < 40; i++) {
      resolveResidentBodies('marcus', a, 0.05)
      resolveResidentBodies('wei', b, 0.05)
    }
    expect(flat(a, b)).toBeCloseTo(BODY_R * 2, 5)
    const away = new THREE.Vector3(first.x - 4, 0, first.z - 2)
    const gap = new THREE.Vector3(a.x - b.x, 0, a.z - b.z)
    expect(away.dot(gap)).toBeGreaterThan(0)

    const [sa, sb] = [a.clone(), b.clone()]
    resolveResidentBodies('marcus', a, 0.05)
    resolveResidentBodies('wei', b, 0.05)
    expect(a.equals(sa) && b.equals(sb)).toBe(true)

    const c = new THREE.Vector3(4, 0, 2)
    bodies.set('marcus', c)
    bodies.set('wei', new THREE.Vector3(4, 0, 2))
    resolveResidentBodies('marcus', c, 0.05)
    expect(c.equals(first)).toBe(true)
  })

  it('ignores its own entry', () => {
    const a = new THREE.Vector3(1, 0, 1)
    bodies.set('marcus', a)
    bodies.set('copy', a)
    resolveResidentBodies('marcus', a, 1)
    expect(a.toArray()).toEqual([1, 0, 1])
  })

  it('pushes straight out of a neighbour by the overlap', () => {
    const a = new THREE.Vector3(0.5, 0, 0)
    bodies.set('marcus', a)
    bodies.set('wei', new THREE.Vector3(0, 0, 0))
    resolveResidentBodies('marcus', a, 1)
    expect(a.x).toBeCloseTo(BODY_R * 2)
    expect(a.z).toBe(0)
  })

  it('caps the step at maxStep', () => {
    const a = new THREE.Vector3(0.1, 0, 0)
    bodies.set('marcus', a)
    bodies.set('wei', new THREE.Vector3(0, 0, 0))
    resolveResidentBodies('marcus', a, 0.02)
    expect(a.x).toBeCloseTo(0.12)
  })

  it('leaves people who are clear, or on another floor, alone', () => {
    const a = new THREE.Vector3(0, 0, 0)
    bodies.set('marcus', a)
    bodies.set('far', new THREE.Vector3(BODY_R * 2 + 0.01, 0, 0))
    bodies.set('upstairs', new THREE.Vector3(0, 3.2, 0))
    resolveResidentBodies('marcus', a, 1)
    expect(a.toArray()).toEqual([0, 0, 0])
  })

  it('steps off the player without moving them', () => {
    const a = new THREE.Vector3(0.2, 0, 0)
    bodies.set('marcus', a)
    player.pos = new THREE.Vector3(0, 0, 0)
    resolveResidentBodies('marcus', a, 1)
    expect(a.x).toBeCloseTo(BODY_R + PLAYER_R)
    expect(player.pos.toArray()).toEqual([0, 0, 0])
  })

  it('gives two residents room when they land on the player together', () => {
    const marcus = new THREE.Vector3(2, 0, 7)
    const shuhui = new THREE.Vector3(2, 0, 7)
    const local = new THREE.Vector3(2, 0, 7)
    bodies.set('marcus', marcus)
    bodies.set('shuhui', shuhui)
    player.pos = local

    for (let frame = 0; frame < 30; frame++) {
      resolveResidentBodies('marcus', marcus, 0.04)
      resolveResidentBodies('shuhui', shuhui, 0.04)
    }

    expect(flat(marcus, shuhui)).toBeGreaterThanOrEqual(BODY_R * 2 - 0.001)
    expect(flat(marcus, local)).toBeGreaterThanOrEqual(BODY_R + PLAYER_R - 0.001)
    expect(flat(shuhui, local)).toBeGreaterThanOrEqual(BODY_R + PLAYER_R - 0.001)
    expect(local.toArray()).toEqual([2, 0, 7])
  })
})

describe('resolveBodies', () => {
  it('lets the player walk beneath a resident on a footbridge', () => {
    const pos = new THREE.Vector3(0, 0, 0)
    bodies.set('upstairs', new THREE.Vector3(0.1, 3.2, 0))
    resolveBodies(pos, PLAYER_R)
    expect(pos.toArray()).toEqual([0, 0, 0])
  })

  it('pushes the player out of a resident in full', () => {
    bodies.set('marcus', new THREE.Vector3(0, 0, 0))
    const p = new THREE.Vector3(0, 0, 0.3)
    resolveBodies(p, PLAYER_R)
    expect(p.z).toBeCloseTo(BODY_R + PLAYER_R)
  })

  it('pushes the player out of a resident on exactly the same spot', () => {
    const m = new THREE.Vector3(2, 0, 2)
    bodies.set('marcus', m)
    const p = new THREE.Vector3(2, 0, 2)
    resolveBodies(p, PLAYER_R)
    expect(flat(p, m)).toBeCloseTo(BODY_R + PLAYER_R)
  })
})
