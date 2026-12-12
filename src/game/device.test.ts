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

async function touch(width: number, height: number, search = '') {
  vi.stubGlobal('window', { innerWidth: width, innerHeight: height, devicePixelRatio: 3, location: { hostname: 'localhost', search } })
  vi.stubGlobal('document', { documentElement: { classList: { add: vi.fn() } } })
  vi.stubGlobal('navigator', { maxTouchPoints: 5, platform: 'Android' })
  return import('./device')
}

it.each([[412, 839], [839, 412], [390, 844]])('starts phone play within a 720p budget at %i by %i and can step in either direction', async (w, h) => {
  const { profile, useQuality } = await touch(w, h)
  const pixels = () => Math.round(w * h * profile(useQuality.getState().level).dpr ** 2)
  const initial = pixels()
  expect(initial).toBeLessThanOrEqual(1280 * 720)
  const { step } = useQuality.getState()
  step(1)
  expect(pixels()).toBeGreaterThan(initial)
  step(-1)
  expect(pixels()).toBe(initial)
  step(-1)
  expect(pixels()).toBeLessThan(initial)
  expect(pixels()).toBeGreaterThanOrEqual(w * h)
})

it('honours high quality on a phone', async () => {
  const { profile, useQuality } = await touch(412, 839, '?q=high')
  useQuality.getState().step(-1)
  expect(profile(useQuality.getState().level).dpr).toBe(2)
})

it('keeps a tablet on its larger starting budget', async () => {
  const { profile, useQuality } = await touch(768, 1024)
  expect(useQuality.getState().level).toBe(2)
  expect(profile(2).dpr).toBeCloseTo(Math.sqrt(2.6e6 / (768 * 1024)))
})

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
