import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function desktop(width: number, height: number, dpr: number, search = '') {
  vi.stubGlobal('window', { innerWidth: width, innerHeight: height, devicePixelRatio: dpr, location: { hostname: 'localhost', search } })
  vi.stubGlobal('navigator', { maxTouchPoints: 0, platform: 'Linux' })
  return import('./device')
}

it.each([[5120, 2880, 1], [2560, 1440, 2]])('bounds the world on 5K displays at %i by %i CSS pixels', async (width, height, dpr) => {
  const { profile } = await desktop(width, height, dpr)
  const pixels = (level: 0 | 1 | 2) => width * height * profile(level).dpr ** 2
  expect(pixels(2)).toBeLessThanOrEqual(4.2e6)
  expect(pixels(1)).toBeLessThan(pixels(2))
  expect(pixels(0)).toBeLessThan(pixels(1))
})

it('keeps desktop sharp at 1080p and rechecks scale after a display change', async () => {
  const { profile } = await desktop(1920, 1080, 1)
  expect(profile(2).dpr).toBe(1)
  Object.assign(window, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2 })
  expect(profile(2).dpr).toBe(1.75)
})

it('keeps an explicit high-quality capture at native 5K', async () => {
  const { profile, useQuality } = await desktop(5120, 2880, 1, '?q=high')
  useQuality.getState().step(-1)
  expect(useQuality.getState().level).toBe(2)
  expect(profile(2).dpr).toBe(1)
})

it('avoids two costly resizes on very large viewports but allows recovery', async () => {
  const { useQuality } = await desktop(5120, 2880, 1)
  expect(useQuality.getState().level).toBe(0)
  useQuality.getState().step(1)
  expect(useQuality.getState().level).toBe(1)
  useQuality.getState().step(-1)
  expect(useQuality.getState().locked).toBe(true)
})

it('can react to later load after a long fast walk and a failed recovery', async () => {
  const { useQuality } = await desktop(1920, 1080, 1)
  const step = useQuality.getState().step
  for (let i = 0; i < 10; i++) step(1)
  step(-1)
  expect(useQuality.getState().level).toBe(1)
  step(1)
  step(-1)
  step(1)
  expect(useQuality.getState().level).toBe(1)
  step(-1)
  expect(useQuality.getState().level).toBe(0)
})
