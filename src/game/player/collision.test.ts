import { Vector3 } from 'three'
import { afterEach, expect, it } from 'vitest'
import { active } from '../districts/active'
import type { AABB } from '../layout'
import { constrainFollowCamera, rayDistance, resolveCircle } from './collision'

const previous = active.def
afterEach(() => { active.def = previous })
const wall = (x: number, right: number): AABB => ({ min: [x, 0, -50], max: [right, 20, 50] })
const load = (colliders: AABB[]) => { active.def = { ...previous, colliders } }

it('finds the next wall after a deep overlap moves the player across multiple cells', () => {
  load([wall(-60, 50), wall(50, 53)])
  const position = new Vector3(9, 0.1, 0)
  resolveCircle(position, 0.38)
  expect(position.x).toBeCloseTo(49.62)
})

it('detects walls on both short follow-camera rays and longer lines of sight across cells', () => {
  const barrier = wall(35, 36)
  load([barrier, ...Array.from({ length: 15 }, (_, i) => wall(100 + i, 101 + i))])
  const direction = new Vector3(1, 0, 0)
  expect(rayDistance(new Vector3(29.5, 1.5, 0), direction, 8)).toBe(5.5)
  expect(rayDistance(new Vector3(-9, 1.5, 0), direction, 70)).toBe(44)
  expect(rayDistance(new Vector3(-9, 1.5, 0), direction, Infinity)).toBe(44)
  load([wall(45, 46)])
  expect(rayDistance(new Vector3(-9, 1.5, 0), direction, 70)).toBe(54)
})

it('keeps the damped camera in front of a wall between it and the player', () => {
  load([wall(4, 5)])
  const anchor = new Vector3(3.62, 1.5, 0)
  const camera = new Vector3(4.8, 1.5, 0.5)
  const direction = new Vector3()
  constrainFollowCamera(anchor, camera, direction)
  expect(camera.x).toBeLessThan(4)
  expect(camera.x).toBeGreaterThanOrEqual(anchor.x)

  camera.set(3.4, 2, 3)
  constrainFollowCamera(anchor, camera, direction)
  expect(camera.toArray()).toEqual([3.4, 2, 3])
})

it('keeps the player out of the water without pulling the camera in', () => {
  load([{ ...wall(2, 5), movementOnly: true }, wall(7, 8)])
  const player = new Vector3(2.1, 0, 0)
  resolveCircle(player, 0.38)
  expect(player.x).toBeCloseTo(1.62)
  const anchor = new Vector3(player.x, 1.5, 0)
  const camera = new Vector3(5.5, 1.5, 0)
  constrainFollowCamera(anchor, camera, new Vector3())
  expect(camera.x).toBe(5.5)
})
