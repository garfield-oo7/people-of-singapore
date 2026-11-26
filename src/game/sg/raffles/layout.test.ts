import { describe, expect, it } from 'vitest'
import { bronzePlinth, buildings, colliders, RAFFLES_SEATS } from './layout'

describe('Raffles Place seat walls', () => {
  it('supports every sitting position across each wall and leaves room to approach from the path', () => {
    expect(RAFFLES_SEATS.length).toBeGreaterThan(0)
    for (const seat of RAFFLES_SEATS) {
      // Seat.h is above the ground: the park's paving is 0.1 m up
      const top = 0.1 + seat.h
      const slots = Math.floor(seat.w / 0.6)
      for (let i = 0; i < slots; i++) {
        const along = (i + 0.5) * (seat.w / slots) - seat.w / 2
        const x = seat.x + Math.cos(seat.yaw) * along
        const z = seat.z - Math.sin(seat.yaw) * along
        const covers = (px: number, pz: number, height: number) =>
          colliders.some((b) => px >= b.min[0] && px <= b.max[0] && pz >= b.min[2] && pz <= b.max[2] && height >= b.min[1] && height <= b.max[1])
        const obstructsBody = colliders.some(({ min, max }) => {
          if (max[1] <= top || min[1] > top + 1.3) return false
          const dx = Math.max(min[0] - x, 0, x - max[0])
          const dz = Math.max(min[2] - z, 0, z - max[2])
          return Math.hypot(dx, dz) < 0.38
        })
        expect(covers(x, z, top)).toBe(true)
        expect(obstructsBody).toBe(false)
        expect(covers(x + Math.sin(seat.yaw) * 0.8, z + Math.cos(seat.yaw) * 0.8, 0.35)).toBe(false)
      }
    }
  })
})

it('leaves the ground-floor approach open beside the curved portico and stops at the recessed glass', () => {
  const blocked = (x: number) => colliders.some((b) => x >= b.min[0] && x <= b.max[0] && 12 >= b.min[2] && 12 <= b.max[2] && b.max[1] >= 2)
  expect(blocked(23)).toBe(false)
  expect(blocked(28)).toBe(true)
})

it('joins the two visible stages of the northeast office tower', () => {
  const lower = buildings.find((part) => part.id === 580002798)!
  const upper = buildings.find((part) => part.id === 580002800)!
  expect(upper.minHeight).toBe(lower.height)
})

it('starts Singapore Land Tower at its podium roof', () => {
  const tower = buildings.find((part) => part.id === 46595418)!
  const podium = buildings.find((part) => part.id === 939684168)!
  expect(tower.minHeight).toBe(podium.height)
})

it('blocks all four corners of the rotated sculpture plinth', () => {
  const { x, z, width, yaw } = bronzePlinth
  for (const dx of [-width / 2, width / 2]) {
    for (const dz of [-width / 2, width / 2]) {
      const px = x + dx * Math.cos(yaw) + dz * Math.sin(yaw)
      const pz = z - dx * Math.sin(yaw) + dz * Math.cos(yaw)
      expect(colliders.some(({ min, max }) => px >= min[0] && px <= max[0] && pz >= min[2] && pz <= max[2] && max[1] >= 1)).toBe(true)
    }
  }
})

it('blocks the tapered corner of the tower on the Battery Road approach', () => {
  const tower = buildings.find((b) => b.id === 325793773)!
  const corner = tower.poly.reduce((tip, p) => p[0] > tip[0] ? p : tip)
  const covered = (x: number, z: number) => colliders.some(({ min, max }) =>
    x >= min[0] - 1e-8 && x <= max[0] + 1e-8 && z >= min[2] - 1e-8 && z <= max[2] + 1e-8 && max[1] > 2)
  expect(covered(...corner)).toBe(true)
  expect(covered(-24.56, -60.76)).toBe(true)
  expect(covered(-23.96, -60.06)).toBe(false)
})
