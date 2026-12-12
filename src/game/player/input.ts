import { useNet } from '../net/useNet'
import { useGame } from '../store'
import { active } from '../districts/active'
import { isMac, isTouch } from '../device'

// Keyboard + mouse-look state, read every frame by the player controller.

export const keys: Record<string, boolean> = {}

/** True when a key event belongs to a text field, so game keys must ignore it. */
export const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}
export const look = { yaw: 0, pitch: 0.22 }
/** The look pitch kept between how far up the district lets you look and a fixed limit looking down. */
export const clampPitch = (p: number) => Math.min(0.8, Math.max(active.def.pitchMin ?? -0.2, p))

/** Virtual joystick (touch): x = strafe, y = forward, both -1..1; run when pushed far. */
export const stick = { x: 0, y: 0, run: false }

/** The game camera (for touch hit-tests from the DOM layer). */
export const camRef = { current: null as import('three').Camera | null }

let installed = false
let dragPoint: { x: number; y: number } | null = null

export function releaseDrag() {
  dragPoint = null
}

function lookBlocked(g: ReturnType<typeof useGame.getState>) {
  return g.phase !== 'play' || useNet.getState().status === 'replaced' || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen ||
    !!g.openId || g.paused || g.portalOpen || !!g.travel || (isMac && (g.trackStage === 'fly' || g.trackStage === 'hold'))
}

export function installInput() {
  if (installed) return () => {}
  installed = true

  const blur = () => {
    for (const k in keys) keys[k] = false
    releaseDrag()
  }
  // macOS drops keyup for keys held while Command is down, so a shortcut must not leave them stuck.
  const shortcut = (e: KeyboardEvent) => {
    if (e.metaKey || e.key === 'Meta') blur()
  }
  const down = (e: KeyboardEvent) => {
    if (isMac && e.metaKey) return
    if (isTyping(e) || useGame.getState().paused) return
    keys[e.code] = true
  }
  const up = (e: KeyboardEvent) => {
    keys[e.code] = false
  }
  const move = (e: MouseEvent) => {
    if (lookBlocked(useGame.getState())) {
      releaseDrag()
      return
    }
    let dx = e.movementX
    let dy = e.movementY
    if (!document.pointerLockElement) {
      if (!dragPoint) return
      if (!(e.buttons & 1)) {
        releaseDrag()
        return
      }
      dx = e.clientX - dragPoint.x
      dy = e.clientY - dragPoint.y
    }
    if (dragPoint) dragPoint = { x: e.clientX, y: e.clientY }
    look.yaw -= dx * 0.0024
    look.pitch = clampPitch(look.pitch + dy * 0.0018)
  }
  const lockChange = () => {
    if (document.pointerLockElement && useNet.getState().status === 'replaced') {
      document.exitPointerLock()
      return
    }
    useGame.getState().setPointerLocked(!!document.pointerLockElement)
  }
  const unsubscribeNet = useNet.subscribe((net, prev) => {
    if (net.status === 'replaced' && prev.status !== 'replaced') blur()
  })
  const unsubscribe = useGame.subscribe((g) => {
    if (dragPoint && lookBlocked(g)) releaseDrag()
  })

  window.addEventListener('keydown', down)
  if (isMac) window.addEventListener('keydown', shortcut, true)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', blur)
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', releaseDrag)
  document.addEventListener('pointerlockchange', lockChange)
  document.addEventListener('visibilitychange', blur)
  return () => {
    installed = false
    unsubscribeNet()
    unsubscribe()
    releaseDrag()
    window.removeEventListener('keydown', down)
    window.removeEventListener('keydown', shortcut, true)
    window.removeEventListener('keyup', up)
    window.removeEventListener('blur', blur)
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', releaseDrag)
    document.removeEventListener('pointerlockchange', lockChange)
    document.removeEventListener('visibilitychange', blur)
  }
}

export function requestLook(drag?: { x: number; y: number }) {
  if (isTouch) return
  const g = useGame.getState()
  if (lookBlocked(g) || document.pointerLockElement) return
  if (drag) dragPoint = drag
  if (isMac) return
  const canvas = document.querySelector<HTMLCanvasElement>('#game-world canvas')
  if (!canvas) return
  try {
    canvas.requestPointerLock()?.catch?.(() => {})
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
