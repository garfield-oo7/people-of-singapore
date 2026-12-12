import { afterEach, describe, expect, it, vi } from 'vitest'

type Listener = (e: unknown) => void
type Game = Record<string, unknown>

function listeners() {
  const on: Record<string, Listener[]> = {}
  return {
    on,
    addEventListener: (type: string, fn: Listener) => {
      ;(on[type] ??= []).push(fn)
    },
    removeEventListener: (type: string, fn: Listener) => {
      on[type] = (on[type] ?? []).filter((f) => f !== fn)
    },
    fire: (type: string, e: unknown = {}) => (on[type] ?? []).forEach((f) => f(e)),
  }
}

async function setup(mac: boolean) {
  vi.resetModules()
  const win = listeners()
  const doc = listeners()
  const canvas = { requestPointerLock: vi.fn(() => Promise.resolve()) }
  const document = {
    ...doc,
    pointerLockElement: null as unknown,
    hidden: false,
    querySelector: () => canvas,
    exitPointerLock: vi.fn(),
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', document)

  let game: Game = { phase: 'play', paused: false, travel: null, openId: null, setPointerLocked: vi.fn() }
  const subs: ((g: Game) => void)[] = []
  const set = (patch: Game) => {
    game = { ...game, ...patch }
    subs.forEach((f) => f(game))
  }
  vi.doMock('../device', () => ({ isTouch: false, isMac: mac }))
  vi.doMock('../districts/active', () => ({ active: { def: { pitchMin: -0.2 } } }))
  vi.doMock('../store', () => ({
    useGame: {
      getState: () => game,
      subscribe: (f: (g: Game) => void) => {
        subs.push(f)
        return () => subs.splice(subs.indexOf(f), 1)
      },
    },
  }))
  const input = await import('./input')
  const uninstall = input.installInput()
  const move = (x: number, y: number, buttons: number) =>
    win.fire('mousemove', { clientX: x, clientY: y, movementX: x, movementY: y, buttons })
  return { input, win, doc, document, canvas, set, move, uninstall }
}

let cleanup: (() => void) | undefined
afterEach(() => {
  cleanup?.()
  cleanup = undefined
  vi.unstubAllGlobals()
  vi.doUnmock('../device')
  vi.doUnmock('../districts/active')
  vi.doUnmock('../store')
})

describe('mouse look on a Mac', () => {
  it('cancels a drag when another tab takes over and requires a fresh press to resume', async () => {
    const { input, move, uninstall } = await setup(true)
    cleanup = uninstall
    const { useNet } = await import('../net/useNet')
    input.requestLook({ x: 10, y: 10 })
    useNet.setState({ status: 'replaced' })
    input.requestLook({ x: 20, y: 10 })
    useNet.setState({ status: 'live' })
    move(50, 10, 1)
    expect(input.look.yaw).toBe(0)
    input.requestLook({ x: 50, y: 10 })
    move(60, 10, 1)
    expect(input.look.yaw).toBeLessThan(0)
  })

  it('turns only while the button is held after a press on the city', async () => {
    const t = await setup(true)
    cleanup = t.uninstall
    const { look } = t.input

    t.move(140, 100, 0)
    expect(look.yaw).toBe(0)

    t.input.requestLook({ x: 100, y: 100 })
    t.move(140, 100, 1)
    expect(look.yaw).toBeCloseTo(-40 * 0.0024)

    const turned = look.yaw
    t.win.fire('mouseup')
    t.move(300, 100, 0)
    expect(look.yaw).toBe(turned)
    t.move(320, 100, 1)
    expect(look.yaw).toBe(turned)
  })

  it('never asks for pointer lock, from a drag or from a menu closing', async () => {
    const t = await setup(true)
    cleanup = t.uninstall
    t.input.requestLook()
    t.move(40, 100, 1)
    expect(t.input.look.yaw).toBe(0)

    t.input.requestLook({ x: 0, y: 100 })
    t.move(40, 100, 1)
    expect(t.canvas.requestPointerLock).not.toHaveBeenCalled()
    expect(t.input.look.yaw).not.toBe(0)
  })

  it.each([
    [{ paused: true }, { paused: false }],
    [{ trackStage: 'fly' }, { trackStage: 'walk' }],
    [{ trackStage: 'hold' }, { trackStage: 'walk' }],
  ])('drops the drag through an interruption with state %j', async (blocked, unblocked) => {
    const t = await setup(true)
    cleanup = t.uninstall
    const { look } = t.input
    t.input.requestLook({ x: 100, y: 100 })
    t.set(blocked)
    t.input.requestLook({ x: 100, y: 100 })
    t.set(unblocked)
    t.move(160, 100, 1)
    expect(look.yaw).toBe(0)
  })

  it('drops the drag when the window loses focus or is hidden', async () => {
    const t = await setup(true)
    cleanup = t.uninstall
    t.input.requestLook({ x: 0, y: 0 })
    t.win.fire('blur')
    t.move(50, 0, 1)
    expect(t.input.look.yaw).toBe(0)
    t.input.requestLook({ x: 0, y: 0 })
    t.doc.fire('visibilitychange')
    t.move(50, 0, 1)
    expect(t.input.look.yaw).toBe(0)
  })
})

describe('mouse look elsewhere', () => {
  it('still captures the mouse on a press and from a menu closing', async () => {
    const t = await setup(false)
    cleanup = t.uninstall
    t.input.requestLook({ x: 100, y: 100 })
    t.input.requestLook()
    expect(t.canvas.requestPointerLock).toHaveBeenCalledTimes(2)
  })

  it('turns from the drag until the lock lands, then from mouse movement with no button', async () => {
    const t = await setup(false)
    cleanup = t.uninstall
    const { look } = t.input
    t.input.requestLook({ x: 100, y: 100 })
    t.move(120, 100, 1)
    expect(look.yaw).toBeCloseTo(-20 * 0.0024)

    t.win.fire('mouseup')
    t.document.pointerLockElement = t.canvas
    look.yaw = 0
    t.move(30, 0, 0)
    expect(look.yaw).toBeCloseTo(-30 * 0.0024)
  })
})
