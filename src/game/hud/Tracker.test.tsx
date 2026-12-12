import { afterEach, expect, it, vi } from 'vitest'

const test = vi.hoisted(() => {
  type Effect = () => void | (() => void)
  const effects = vi.fn<(effect: Effect, deps: readonly unknown[]) => void>()
  const player = { pos: { x: 0, z: 0 } }
  const dist = { current: { textContent: '' } }
  const game = {
    trip: { target: { kind: 'portal' }, to: { x: 10, z: 0 } },
    trackStage: 'fly',
    stopTracking: vi.fn(),
  }
  return { effects, player, dist, game }
})
vi.mock('react', () => ({ useEffect: test.effects, useRef: () => test.dist }))
vi.mock('../people/bodies', () => ({ player: test.player }))
vi.mock('../people/directory', () => ({}))
vi.mock('../player/input', () => ({}))
vi.mock('../store', () => ({ useGame: (select: (g: typeof test.game) => unknown) => select(test.game) }))
vi.mock('../travel/trip', () => ({
  bannerTag: () => 'HEADING TO',
  legEnd: (trip: typeof test.game.trip) => trip.to,
}))

import { Tracker } from './Tracker'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('writes the rounded distance again when the trip, stage or distance element changes', () => {
  let raf: FrameRequestCallback | undefined
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    raf = callback
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('window', new EventTarget())
  const writes: string[] = []
  const span = () => ({
    set textContent(value: string) {
      writes.push(value)
    },
  })
  test.dist.current = span()
  let deps: readonly unknown[] | undefined
  let cleanup: void | (() => void) = undefined
  const render = () => {
    Tracker()
    const [effect, next] = test.effects.mock.calls.at(-1)!
    if (deps && next.every((value, i) => Object.is(value, deps?.[i]))) return
    cleanup?.()
    cleanup = effect()
    deps = next
  }

  render()
  raf?.(1)
  test.player.pos.x = 0.2
  raf?.(2)
  expect(writes).toEqual(['10m'])

  test.player.pos.x = 1
  raf?.(3)
  expect(writes).toEqual(['10m', '9m'])

  test.game.trackStage = 'hold'
  render()
  expect(writes.at(-1)).toBe('9m')
  expect(writes).toHaveLength(3)

  test.game.trip = { ...test.game.trip, to: { x: 1, z: 9 } }
  render()
  expect(writes.at(-1)).toBe('9m')
  expect(writes).toHaveLength(4)

  test.dist.current = span()
  raf?.(4)
  expect(writes.at(-1)).toBe('9m')
  expect(writes).toHaveLength(5)
})
