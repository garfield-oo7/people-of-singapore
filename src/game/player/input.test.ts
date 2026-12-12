import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Mac mouse-look: hover look before any capture, and a capture that must not outlive the game being replaced.
// Each case loads a fresh input module behind fresh browser stubs, so no state carries between cases or files.
vi.mock('../device', () => ({ isTouch: false, freePointerLook: true }))
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))

class Canvas extends EventTarget {
  classList = { add() {}, remove() {} }
  closest() { return this }
  requestPointerLock() { return Promise.resolve() }
}

function browser() {
  const canvas = new Canvas()
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    pointerLockElement: null as Canvas | null,
    hasFocus: () => true,
    /** Off: exitPointerLock only asks, and the test confirms the unlock later, as a browser may. */
    syncExit: true,
    exitPointerLock: vi.fn(() => {
      if (doc.syncExit) unlock()
    }),
    querySelector: () => canvas,
  })
  const win = Object.assign(new EventTarget(), { innerWidth: 1280, location: { search: '', hostname: 'localhost' } })
  const unlock = () => {
    doc.pointerLockElement = null
    doc.dispatchEvent(new Event('pointerlockchange'))
  }
  return { canvas, doc, win, unlock }
}

let page: ReturnType<typeof browser>
let input: typeof import('./input')
let useGame: typeof import('../store')['useGame']
let useNet: typeof import('../net/useNet')['useNet']
let uninstall: () => void

beforeEach(async () => {
  page = browser()
  vi.stubGlobal('HTMLCanvasElement', Canvas)
  vi.stubGlobal('document', page.doc)
  vi.stubGlobal('window', page.win)
  vi.resetModules()
  input = await import('./input')
  ;({ useGame } = await import('../store'))
  ;({ useNet } = await import('../net/useNet'))
  const { active } = await import('../districts/active')
  active.def = { id: 'raffles' } as typeof active.def
  useGame.setState({ phase: 'play', paused: false })
  useNet.setState({ status: 'live' })
  uninstall = input.installInput()
})
afterEach(() => {
  uninstall()
  vi.unstubAllGlobals()
})

function sweep() {
  const before = input.look.yaw
  for (const x of [600, 650, 700]) {
    const e = Object.assign(new Event('mousemove'), { clientX: x, clientY: 400, movementX: 0, movementY: 0, metaKey: false, altKey: false })
    Object.defineProperty(e, 'target', { value: page.canvas })
    page.win.dispatchEvent(e)
  }
  return input.look.yaw - before
}
function capture() {
  input.requestMacLook()
  page.doc.pointerLockElement = page.canvas
  page.doc.dispatchEvent(new Event('pointerlockchange'))
}

describe('Mac mouse-look', () => {
  it('keeps hover look after switching away when nothing was captured', () => {
    expect(sweep()).not.toBe(0)
    page.win.dispatchEvent(new Event('blur'))
    expect(sweep()).not.toBe(0)
  })

  it('stops hover look after switching away from a captured pointer, until the next click', () => {
    capture()
    page.win.dispatchEvent(new Event('blur'))
    expect(page.doc.pointerLockElement).toBe(null)
    expect(sweep()).toBe(0)
  })

  it('lets go of a capture granted after another tab took over', () => {
    input.requestMacLook()
    useNet.setState({ status: 'replaced' })
    page.doc.pointerLockElement = page.canvas
    page.doc.dispatchEvent(new Event('pointerlockchange'))
    expect(page.doc.exitPointerLock).toHaveBeenCalled()
    expect(page.doc.pointerLockElement).toBe(null)
    expect(useGame.getState().pointerLocked).toBe(false)
  })

  it('does not start a capture or hover look while replaced', () => {
    useNet.setState({ status: 'replaced' })
    expect(sweep()).toBe(0)
    const request = vi.spyOn(page.canvas, 'requestPointerLock')
    input.requestMacLook()
    expect(request).not.toHaveBeenCalled()
  })

  it('keeps hover look after switching away while the first capture is still pending', () => {
    input.requestMacLook()
    page.win.dispatchEvent(new Event('blur'))
    page.doc.pointerLockElement = page.canvas
    page.doc.dispatchEvent(new Event('pointerlockchange'))
    expect(page.doc.pointerLockElement).toBe(null)
    expect(sweep()).not.toBe(0)
  })

  it('keeps hover look through Play Here when frames and focus changes run before the unlock lands', () => {
    capture()
    page.doc.syncExit = false
    useNet.setState({ status: 'replaced' })
    input.advancePointerLook(0.016, false)
    page.win.dispatchEvent(new Event('blur'))
    page.unlock()
    page.doc.syncExit = true
    useNet.setState({ status: 'live' })
    expect(sweep()).not.toBe(0)
  })

  it('still stops hover look when the player releases a capture after a takeover and Play Here', () => {
    capture()
    useNet.setState({ status: 'replaced' })
    useNet.setState({ status: 'live' })
    capture()
    page.unlock()
    expect(sweep()).toBe(0)
  })

  it.each([
    { order: 'unlock, then Play Here', lateUnlock: false },
    { order: 'Play Here, then a late unlock', lateUnlock: true },
  ])('restores hover look after Play Here from a held capture ($order)', ({ lateUnlock }) => {
    capture()
    page.doc.syncExit = false
    useNet.setState({ status: 'replaced' })
    if (!lateUnlock) page.unlock()
    useNet.setState({ status: 'connecting' })
    useNet.setState({ status: 'live' })
    if (lateUnlock) page.unlock()
    expect(sweep()).not.toBe(0)
  })
})
