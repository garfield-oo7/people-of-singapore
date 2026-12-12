import { useGame } from '../store'
import { active } from '../districts/active'
import { isTouch, freePointerLook } from '../device'
import { useNet } from '../net/useNet'

// Keyboard + mouse-look state, read every frame by the player controller.

export const keys: Record<string, boolean> = {}

/** True when a key event belongs to a text field, so game keys must ignore it. */
export const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}
export const look = { yaw: 0, pitch: 0.22, dragging: false }
/** The look pitch kept between how far up the district lets you look and a fixed limit looking down. */
export const clampPitch = (p: number) => Math.min(0.8, Math.max(active.def.pitchMin ?? -0.2, p))

/** Virtual joystick (touch): x = strafe, y = forward, both -1..1; run when pushed far. */
export const stick = { x: 0, y: 0, run: false }

/** The game camera (for touch hit-tests from the DOM layer). */
export const camRef = { current: null as import('three').Camera | null }


let installed = false
let dragPoint: { x: number; y: number } | null = null
let pointerPoint: { x: number; y: number; canvas: HTMLCanvasElement } | null = null
let macLookCanvas: HTMLCanvasElement | null = null
/** The player let go of a confirmed capture: hover look stays off until the next capture click. Set only by lockChange. */
let macLookReleased = false
/** The capture is being dropped because another tab took over, not by the player: Play Here keeps hover look. */
let replacedUnlock = false
let edgeSide = 0
let edgeRate = 0
const EDGE_WIDTH = 36
const EDGE_TURN_RATE = 1.65
const FREE_LOOK_YAW = 0.0013
const FREE_LOOK_PITCH = 0.0012

function resetPointerLook() {
  pointerPoint?.canvas.classList.remove('free-look')
  pointerPoint = null
  edgeSide = 0
  edgeRate = 0
}

export function releaseMacLook() {
  const canvas = macLookCanvas
  macLookCanvas = null
  if (canvas && document.pointerLockElement === canvas) document.exitPointerLock()
}

function lookBlocked(g: ReturnType<typeof useGame.getState>) {
  return g.phase !== 'play' || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen ||
    !!g.openId || g.paused || g.portalOpen || !!g.travel
}

function canFreeLook(g: ReturnType<typeof useGame.getState>) {
  return !isTouch && !document.hidden && document.hasFocus() && !lookBlocked(g) &&
    g.trackStage !== 'fly' && g.trackStage !== 'hold' && useNet.getState().status !== 'replaced'
}

function macLookDenied() {
  if (!macLookCanvas || document.pointerLockElement) return
  macLookCanvas = null
  useGame.getState().showToast('MOUSE CAPTURE UNAVAILABLE · HOLD OPTION TO RECENTER')
}

/** Continue turning while the free pointer rests at a horizontal edge. */
export function advancePointerLook(dt: number, mapOpen: boolean) {
  if (!freePointerLook || (!pointerPoint && !macLookCanvas)) return
  if (mapOpen || !canFreeLook(useGame.getState())) {
    resetPointerLook()
    releaseMacLook()
  } else if (!document.pointerLockElement) {
    look.yaw -= edgeRate * dt
  }
}

export function installInput() {
  if (installed) return () => {}
  installed = true

  const releaseDrag = () => {
    look.dragging = false
    dragPoint = null
  }
  const blur = () => {
    for (const k in keys) keys[k] = false
    releaseDrag()
    resetPointerLook()
    releaseMacLook()
  }
  const shortcut = (e: KeyboardEvent) => {
    if (e.metaKey || e.key === 'Meta') blur()
    else if (e.key === 'Alt' && !document.pointerLockElement) resetPointerLook()
  }
  const down = (e: KeyboardEvent) => {
    if (freePointerLook && e.metaKey) return
    if (isTyping(e) || useGame.getState().paused) return
    keys[e.code] = true
  }
  const up = (e: KeyboardEvent) => {
    keys[e.code] = false
  }
  const move = (e: MouseEvent) => {
    const g = useGame.getState()
    if (freePointerLook) {
      const locked = document.pointerLockElement
      if (locked) {
        if (locked === macLookCanvas && !e.metaKey && canFreeLook(g)) {
          look.yaw -= e.movementX * FREE_LOOK_YAW
          look.pitch = clampPitch(look.pitch + e.movementY * FREE_LOOK_PITCH)
        }
        return
      }
      const canvas = e.target
      if (macLookReleased || !canFreeLook(g) || e.metaKey || e.altKey || !(canvas instanceof HTMLCanvasElement) || !canvas.closest('#game-world')) {
        resetPointerLook()
        return
      }
      const x = e.clientX
      if (pointerPoint?.canvas !== canvas) {
        resetPointerLook()
        canvas.classList.add('free-look')
      }
      const previous = pointerPoint
      pointerPoint = { x, y: e.clientY, canvas }
      if (!previous) return

      const dx = x - previous.x
      const width = window.innerWidth
      look.pitch = clampPitch(look.pitch + (e.clientY - previous.y) * FREE_LOOK_PITCH)
      const returning = edgeSide * dx < 0
      if (edgeSide * (x - width / 2) <= 0) edgeSide = 0
      if (returning) {
        edgeRate = 0
        return
      }

      if (dx !== 0) {
        const distance = dx < 0 ? x : width - x
        const edgeDepth = Math.max(0, Math.min(1, 1 - distance / EDGE_WIDTH))
        edgeRate = Math.sign(dx) * edgeDepth * edgeDepth * EDGE_TURN_RATE
        if (edgeDepth > 0) edgeSide = Math.sign(dx)
      }
      look.yaw -= dx * FREE_LOOK_YAW
      return
    }
    if (lookBlocked(g)) {
      releaseDrag()
      return
    }
    if (!document.pointerLockElement && !look.dragging) return
    if (!document.pointerLockElement && !(e.buttons & 1)) {
      releaseDrag()
      return
    }
    const dx = dragPoint && !document.pointerLockElement ? e.clientX - dragPoint.x : e.movementX
    const dy = dragPoint && !document.pointerLockElement ? e.clientY - dragPoint.y : e.movementY
    if (look.dragging) dragPoint = { x: e.clientX, y: e.clientY }
    look.yaw -= dx * 0.0024
    look.pitch = clampPitch(look.pitch + dy * 0.0018)
  }
  const leave = (e: MouseEvent) => {
    if (pointerPoint && e.target === pointerPoint.canvas) resetPointerLook()
  }
  const lockChange = () => {
    const element = document.pointerLockElement
    const g = useGame.getState()
    if (freePointerLook) {
      resetPointerLook()
      if (!element) {
        macLookCanvas = null
        // g.pointerLocked: this ends a capture that was granted and accepted, not a pending or rejected one.
        if (g.pointerLocked && !replacedUnlock && useNet.getState().status !== 'replaced') macLookReleased = true
        replacedUnlock = false
      } else if (element.closest('#game-world') && (element !== macLookCanvas || !canFreeLook(g))) {
        macLookCanvas = null
        document.exitPointerLock()
        return
      }
    }
    g.setPointerLocked(!!element)
  }
  const releaseIfBlocked = () => {
    if (macLookCanvas && !document.pointerLockElement && !canFreeLook(useGame.getState())) releaseMacLook()
  }
  const netChange = (net: ReturnType<typeof useNet.getState>, prev: ReturnType<typeof useNet.getState>) => {
    if (net.status === 'replaced' && prev.status !== 'replaced' && document.pointerLockElement) {
      replacedUnlock = true
      macLookCanvas = null
      document.exitPointerLock()
    }
    releaseIfBlocked()
  }
  const unsubscribes = freePointerLook ? [useGame.subscribe(releaseIfBlocked), useNet.subscribe(netChange)] : []

  window.addEventListener('keydown', down)
  if (freePointerLook) window.addEventListener('keydown', shortcut, true)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', blur)
  window.addEventListener('resize', resetPointerLook)
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', releaseDrag)
  window.addEventListener('mouseout', leave)
  document.addEventListener('pointerlockchange', lockChange)
  document.addEventListener('pointerlockerror', macLookDenied)
  document.addEventListener('visibilitychange', blur)
  return () => {
    installed = false
    replacedUnlock = false
    for (const stop of unsubscribes) stop()
    releaseDrag()
    resetPointerLook()
    releaseMacLook()
    window.removeEventListener('keydown', down)
    window.removeEventListener('keydown', shortcut, true)
    window.removeEventListener('keyup', up)
    window.removeEventListener('blur', blur)
    window.removeEventListener('resize', resetPointerLook)
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', releaseDrag)
    window.removeEventListener('mouseout', leave)
    document.removeEventListener('pointerlockchange', lockChange)
    document.removeEventListener('pointerlockerror', macLookDenied)
    document.removeEventListener('visibilitychange', blur)
  }
}

/** Mac capture starts from an explicit click. Hover look is also available if capture is refused. */
export function requestMacLook() {
  if (!freePointerLook || macLookCanvas || document.pointerLockElement || !canFreeLook(useGame.getState())) return
  const canvas = document.querySelector<HTMLCanvasElement>('#game-world canvas')
  if (!canvas) return
  macLookReleased = false
  replacedUnlock = false
  macLookCanvas = canvas
  try {
    canvas.requestPointerLock()?.catch?.(macLookDenied)
  } catch {
    macLookDenied()
  }
}

/** Start a canvas drag, or recapture mouse-look on other platforms. */
export function requestLook(drag?: { x: number; y: number }) {
  if (isTouch || freePointerLook) return
  const g = useGame.getState()
  if (lookBlocked(g) || document.pointerLockElement) return
  const canvas = document.querySelector<HTMLCanvasElement>('#game-world canvas')
  if (!canvas) return
  if (drag) {
    dragPoint = drag
    look.dragging = true
  }
  try {
    canvas.requestPointerLock()?.catch?.(() => {})
  } catch {
    // pointer lock unavailable — drag-to-look still works
  }
}

/** Held keyboard or joystick input stays active between events. */
export function hasHeldInput() {
  return edgeRate !== 0 || stick.x !== 0 || stick.y !== 0 || Object.values(keys).some(Boolean)
}

/** Capture the wake event before any HUD handler stops propagation. */
export function listenForInput(wake: () => void) {
  const events = ['keydown', 'keyup', 'pointerdown', 'pointermove', 'pointerup', 'wheel'] as const
  for (const event of events) window.addEventListener(event, wake, { capture: true, passive: true })
  return () => {
    for (const event of events) window.removeEventListener(event, wake, true)
  }
}
