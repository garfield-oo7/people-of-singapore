import { useGame } from '../store'
import { active } from '../districts/active'
import { isTouch, freePointerLook } from '../device'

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

export function installInput() {
  if (installed) return () => {}
  installed = true

  const down = (e: KeyboardEvent) => {
    if (isTyping(e) || useGame.getState().paused) return
    keys[e.code] = true
  }
  const up = (e: KeyboardEvent) => {
    keys[e.code] = false
  }
  const blur = () => {
    for (const k in keys) keys[k] = false
    look.dragging = false
    dragPoint = null
  }
  const move = (e: MouseEvent) => {
    const g = useGame.getState()
    if (g.phase !== 'play' || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen || g.openId || g.paused || g.portalOpen || g.travel) {
      release()
      return
    }
    if (freePointerLook) {
      if (isTouch || !document.hasFocus() || e.metaKey || !(e.target instanceof HTMLCanvasElement)
        || !e.target.closest('#game-world')) {
        release()
        return
      }
      const previous = dragPoint
      dragPoint = { x: e.clientX, y: e.clientY }
      if (previous) {
        look.yaw -= (e.clientX - previous.x) * 0.0024
        look.pitch = clampPitch(look.pitch + (e.clientY - previous.y) * 0.0018)
      }
      return
    }
    if (!document.pointerLockElement && !look.dragging) return
    if (!document.pointerLockElement && !(e.buttons & 1)) {
      release()
      return
    }
    const dx = dragPoint && !document.pointerLockElement ? e.clientX - dragPoint.x : e.movementX
    const dy = dragPoint && !document.pointerLockElement ? e.clientY - dragPoint.y : e.movementY
    if (look.dragging) dragPoint = { x: e.clientX, y: e.clientY }
    look.yaw -= dx * 0.0024
    look.pitch = clampPitch(look.pitch + dy * 0.0018)
  }
  const release = () => {
    look.dragging = false
    dragPoint = null
  }
  const leave = (e: MouseEvent) => {
    if (freePointerLook && e.target instanceof HTMLCanvasElement) release()
  }
  const lockChange = () => useGame.getState().setPointerLocked(!!document.pointerLockElement)

  window.addEventListener('keydown', down)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', blur)
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', release)
  window.addEventListener('mouseout', leave)
  document.addEventListener('pointerlockchange', lockChange)
  return () => {
    installed = false
    window.removeEventListener('keydown', down)
    window.removeEventListener('keyup', up)
    window.removeEventListener('blur', blur)
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', release)
    window.removeEventListener('mouseout', leave)
    document.removeEventListener('pointerlockchange', lockChange)
  }
}

/** Start a canvas drag, or recapture mouse-look on platforms that use pointer lock. */
export function requestLook(drag?: { x: number; y: number }) {
  if (isTouch || freePointerLook) return
  const g = useGame.getState()
  if (g.openId || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen || g.paused) return
  if (drag) {
    dragPoint = drag
    look.dragging = true
  }
  const canvas = document.querySelector<HTMLCanvasElement>('.game-root canvas')
  try {
    const p = canvas?.requestPointerLock() as unknown as Promise<void> | undefined
    p?.catch?.(() => {})
  } catch {
    // pointer lock unavailable — drag-to-look still works
  }
}

/** Held keyboard or joystick input stays active between events. */
export function hasHeldInput() {
  return stick.x !== 0 || stick.y !== 0 || Object.values(keys).some(Boolean)
}

/** Capture the wake event before any HUD handler stops propagation. */
export function listenForInput(wake: () => void) {
  const events = ['keydown', 'keyup', 'pointerdown', 'pointermove', 'pointerup', 'wheel'] as const
  for (const event of events) window.addEventListener(event, wake, { capture: true, passive: true })
  return () => {
    for (const event of events) window.removeEventListener(event, wake, true)
  }
}
