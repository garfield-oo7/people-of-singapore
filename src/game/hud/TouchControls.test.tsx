import { afterEach, expect, it, vi } from 'vitest'

const touch = vi.hoisted(() => ({
  stick: { x: 0, y: 0, run: false },
  look: { yaw: 0, pitch: 0 },
  effects: vi.fn<(effect: () => void | (() => void)) => void>(),
}))
vi.mock('react', () => ({
  useEffect: touch.effects,
  useState: (value: unknown) => [value, vi.fn()],
  useRef: (current: unknown) => ({ current }),
}))
vi.mock('../device', () => ({ isTouch: true }))
vi.mock('../player/input', () => ({ stick: touch.stick, look: touch.look, clampPitch: (p: number) => p }))
vi.mock('../people/bodies', () => ({}))
vi.mock('../store', () => ({ useGame: (select: (g: object) => unknown) => select({ phase: 'play' }) }))
vi.mock('../map/state', () => ({ openMap: vi.fn(), useMap: () => false }))
vi.mock('../net/useNet', () => ({ useNet: () => false }))

import { TouchControls } from './TouchControls'

afterEach(() => {
  vi.unstubAllGlobals()
  touch.effects.mockClear()
})

it.each(['blur', 'visibilitychange'])('releases both thumbs on %s without waiting for pointerup', event => {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 800, innerHeight: 400 }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: true }))
  const layer = TouchControls()!.props.children[0].props
  const cleanups = touch.effects.mock.calls.map(([effect]) => effect())
  const thumb = { pointerId: 2, clientX: 600, clientY: 100 }
  layer.onPointerDown(thumb)
  layer.onPointerMove({ ...thumb, clientX: 630 })
  const yaw = touch.look.yaw
  expect(yaw).not.toBe(0)
  Object.assign(touch.stick, { x: 0.6, y: 0.8, run: true })
  const target = event === 'blur' ? window : document
  target.dispatchEvent(new Event(event))
  layer.onPointerMove({ ...thumb, clientX: 670 })
  expect(touch.look.yaw).toBe(yaw)
  expect(touch.stick).toEqual({ x: 0, y: 0, run: false })
  for (const cleanup of cleanups) cleanup?.()
})
