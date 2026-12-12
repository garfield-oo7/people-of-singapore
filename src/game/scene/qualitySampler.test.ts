import { expect, it } from 'vitest'
import { createQualitySampler } from './qualitySampler'

it('steps down for short 20 fps walks just as it does for a continuous walk', () => {
  const continuous = createQualitySampler()
  const bursts = createQualitySampler()
  const uninterrupted = []
  const interrupted = []
  for (let now = 0; now < 4200; now += 50) {
    const sample = continuous(now)
    if (sample) uninterrupted.push(sample)
  }
  for (let walk = 0; walk < 7; walk++) {
    for (let elapsed = 0; elapsed < 700; elapsed += 50) {
      const sample = bursts(walk * 2100 + elapsed)
      if (sample) interrupted.push(sample)
    }
    bursts(null)
  }
  expect(uninterrupted).toEqual(Array(3).fill({ fps: 20, direction: -1 }))
  expect(interrupted).toEqual(uninterrupted)
})

it('excludes the capped interval from the first window after resume', () => {
  const sample = createQualitySampler()
  for (let now = 0; now < 200; now += 16) expect(sample(now)).toBeUndefined()
  for (let now = 200; now < 60_200; now += 1000 / 30) expect(sample(null)).toBeUndefined()
  for (let i = 0; i < 169; i++) expect(sample(60_200 + i * 16)).toBeUndefined()
  expect(sample(60_200 + 169 * 16)).toEqual({ fps: 63, direction: 0 })
})

it.each([[40, -1], [54, -1], [57, 0], [60, 0]])('targets smooth play at %i fps without oscillating near the threshold', (fps, direction) => {
  const sample = createQualitySampler()
  let result
  for (let i = 0; i < fps * 4 && !result; i++) result = sample(i * 1000 / fps)
  expect(result?.direction).toBe(direction)
})

it('waits for idle before raising quality after sustained smooth play', () => {
  const sample = createQualitySampler()
  const changes = []
  for (let i = 0; i < 2520; i++) {
    const result = sample(i * 1000 / 60)
    if (result?.direction) changes.push(result.direction)
  }
  expect(changes).toEqual([])
  expect(sample(null)).toBeUndefined()
  expect(sample(null, true)?.direction).toBe(1)
  expect(sample(null, true)).toBeUndefined()
})

it('withdraws a pending increase if movement gets slow again', () => {
  const sample = createQualitySampler()
  for (let i = 0; i < 1200; i++) sample(i * 1000 / 60)
  for (let i = 0; i < 100; i++) sample(20000 + i * 50)
  expect(sample(null, true)).toBeUndefined()
})
