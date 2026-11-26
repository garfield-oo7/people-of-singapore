import { expect, it } from 'vitest'
import { registerMovingVehicleBodies, resolveMovingVehicles } from './collision'

const pose = { x: 5, y: 0, z: 3, yaw: Math.PI / 2, pitch: 0 }
const radius = 0.38

it.each([
  { kind: 'car', face: 0.93 },
  { kind: 'taxi', face: 0.93 },
  { kind: 'bus', face: 1.23 },
] as const)('blocks a player running into the side of a $kind', ({ kind, face }) => {
  const remove = registerMovingVehicleBodies([{ kind, pose }])
  try {
    const player = { x: 5, y: 0, z: 6 }
    for (let i = 0; i < 18; i++) {
      player.z -= 0.34
      resolveMovingVehicles(player, radius)
    }
    expect(player.x).toBeCloseTo(5)
    expect(player.z).toBeCloseTo(3 + face + radius)
  } finally {
    remove()
  }
})

it('clears the front of a bus without blocking other levels or leaving a collider behind on travel', () => {
  const remove = registerMovingVehicleBodies([{ kind: 'bus', pose }])
  const player = { x: 10.2, y: 4, z: 3 }
  try {
    resolveMovingVehicles(player, radius)
    expect(player.x).toBe(10.2)
    player.y = 0
    resolveMovingVehicles(player, radius)
    expect(player.x).toBeCloseTo(10.48)
  } finally {
    remove()
  }
  player.x = 10.2
  resolveMovingVehicles(player, radius)
  expect(player.x).toBe(10.2)
})
