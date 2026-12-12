import { afterEach, expect, it, vi } from 'vitest'
import type { Surface } from '../districts/active'

const audio = vi.hoisted(() => ({
  ready: () => true,
  out: vi.fn(() => 'local'),
  at: vi.fn(() => 'spatial'),
  playSample: vi.fn(),
}))
const surface = vi.hoisted(() => vi.fn<() => Surface>())
vi.mock('./engine', () => audio)
vi.mock('../districts/active', () => ({ active: { def: { surface } } }))
vi.mock('../characters/roster', () => ({ styleOf: () => 'designer' }))
import { footstep, STEP_SAMPLES } from './footsteps'

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })

it.each([
  ['sand', 'sand', 1, 0.55],
  ['grass', 'grass', 1, 0.7],
  ['asphalt', 'concrete', 0.9, 0.55],
  ['pavers', 'concrete', 1.02, 0.6],
  ['kota', 'wood', 1.2, 0.45],
] as const)('routes local and remote %s footfalls through sfx', (floor, material, rate, gain) => {
  surface.mockReturnValue(floor)
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  const clip = `footstep_${material}_002`
  expect(STEP_SAMPLES).toContain(clip)
  footstep('designer', 12, 0, 34, false, true)
  expect(audio.out).toHaveBeenCalledWith('sfx')
  expect(audio.playSample).toHaveBeenLastCalledWith(clip, { at: 'local', rate, gain: gain * 0.7 * 0.75 })
  footstep('designer', 12, 0, 34, true, false)
  expect(audio.at).toHaveBeenCalledWith(12, 0.1, 34, 'sfx', 2.5)
  expect(audio.playSample).toHaveBeenLastCalledWith(clip, { at: 'spatial', rate, gain: gain * 0.9 })
})
