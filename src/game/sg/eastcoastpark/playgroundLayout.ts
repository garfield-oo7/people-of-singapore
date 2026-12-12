import type { AABB } from '../../layout'
import type { Pt } from '../osm'
import { ECP } from './palette'

export const tower = { x: -178, z: -12 }
export const playPads = [
  { x: -168, z: -18, rx: 47, rz: 23.7, color: ECP.playPaving, y: 0.063 },
  { x: tower.x - 2, z: tower.z, rx: 19, rz: 14, color: ECP.playBlue, y: 0.066 },
  { x: tower.x - 2, z: tower.z + 1, rx: 16.8, rz: 11.5, color: ECP.playOchre, y: 0.069 },
  { x: tower.x - 5, z: tower.z + 16, rx: 7.8, rz: 3.7, color: ECP.swingMat, y: 0.068 },
]

export function onPlayground(x: number, z: number) {
  return playPads.some(pad => ((x - pad.x) / pad.rx) ** 2 + ((z - pad.z) / pad.rz) ** 2 <= 1)
}

// Local positions around the lighthouse. Each slide starts at its own deck.
export const slides = [
  { dx: 0, dz: 1, width: 1.5, height: 5.25, run: 9 },
  { dx: 1, dz: 0, width: 0.88, height: 3.65, run: 7 },
  { dx: 0, dz: -1, width: 0.88, height: 2.05, run: 5 },
]
export function slideProfile(height: number, run: number): Pt[] {
  return [[2, height], [3, height - 0.1], [run + 0.4, 0.56], [run + 1.6, 0.35], [run + 2.4, 0.35]]
}
export const sailPoles: Pt[] = [[-7, 7], [6, 10], [8, -6]]
export const swingPoles: Pt[] = [[-8, 14], [-8, 18], [-2, 14], [-2, 18]]

export function playColliders(): AABB[] {
  const boxes: AABB[] = []
  function solid(x: number, z: number, w: number, d: number, low: number, high: number) {
    boxes.push({ min: [tower.x + x - w / 2, low, tower.z + z - d / 2],
      max: [tower.x + x + w / 2, high, tower.z + z + d / 2] })
  }
  solid(0, 0, 4.3, 4.3, 0, 8)
  solid(-12, 0, 2.2, 2.2, 0, 4.3)
  solid(-7, 0, 8, 1.45, 2.45, 4.4)
  for (const [x, z] of sailPoles) solid(x, z, 0.24, 0.24, 0, 5)
  for (const [x, z] of swingPoles) solid(x, z, 0.24, 0.24, 0, 3)
  for (const x of [-6.5, -3.5]) solid(x, 16, 0.85, 0.42, 0.48, 0.95)
  for (const { dx, dz, width, height, run } of slides) {
    const profile = slideProfile(height, run)
    for (let i = 1; i < profile.length; i++) {
      const [start, top] = profile[i - 1], [end, bottom] = profile[i]
      const steps = Math.ceil(end - start)
      const length = (end - start) / steps
      for (let j = 0; j < steps; j++) {
        const mid = start + (j + 0.5) * length
        solid(dx * mid, dz * mid, dx ? length : width, dz ? length : width,
          top + (bottom - top) * (j + 1) / steps - 0.15, top + (bottom - top) * j / steps + 0.38)
      }
    }
  }
  return boxes
}
