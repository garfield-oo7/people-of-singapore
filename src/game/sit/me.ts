import { create } from 'zustand'
import { claim, nearestFree, release } from './occupancy'
import type { Place } from './places'

// You, sitting. E (or a tap on the prompt) near a free place sits you down; E, a fresh press of a move key
// or a trip setting off stands you up. The player controller calls sitStep every frame and draws you where it says.

/** How far you can be from a place to sit on it, m. */
const REACH = 1.4
const DOWN_S = 0.45
const UP_S = 0.4

/** Your claim on a place (residents claim with themselves). */
export const ME = Symbol('me')

type Sitting =
  | { stage: 'down'; place: Place; from: [number, number]; face: number; t: number }
  | { stage: 'seated'; place: Place; from: [number, number] }
  | { stage: 'up'; place: Place; to: [number, number]; t: number }

/** What the prompt shows: a free place you would sit on, or that you're sitting. */
export const useSit = create<{ near: Place | null; seated: boolean }>(() => ({ near: null, seated: false }))

let sitting: Sitting | null = null
let pressed = false

/** E or the prompt: sit on the place on offer, or stand up. */
export const pressSit = () => void (pressed = true)

/** Off the seat at once (changing district, creating a character, a teleport). */
export function leaveSeat() {
  sitting = null
  pressed = false
  release(ME)
  useSit.setState({ near: null, seated: false })
}

/** On a seat, or getting on or off one: movement and collisions wait. */
export const isSitting = () => sitting !== null
/** Settled on the seat (what the live city is told). */
export const isSeated = () => sitting?.stage === 'seated'

const ease = (t: number) => t * t * (3 - 2 * t)
function lerpAngle(a: number, b: number, k: number) {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * k
}

export type SitFrame = { x: number; z: number; face: number; k: number; h: number }

/**
 * One frame. `play`: you're free to act (no menu, no cinematic), so seats are offered and E works;
 * `up`: get up now, whatever is on screen (a fresh move key, a trip setting off);
 * `person`: how far the person you'd talk to is (a place nearer than them is offered instead).
 * Returns where to draw you while you're on a seat, or null when you're on your feet.
 */
export function sitStep(x: number, z: number, face: number, dt: number, play: boolean, up: boolean, person = Infinity): SitFrame | null {
  let press = pressed
  pressed = false
  if (!sitting) {
    const near = play ? nearestFree(x, z, REACH, ME) : null
    const offer = near && near.d < person ? near.place : null
    if (offer !== useSit.getState().near) useSit.setState({ near: offer })
    if (!(press && offer)) return null
    claim(offer, ME)
    sitting = { stage: 'down', place: offer, from: [x, z], face, t: 0 }
    useSit.setState({ near: null, seated: true })
    press = false // that press sat you down
  }
  const s = sitting
  if (((play && press) || up) && s.stage !== 'up') {
    // Reverse the path to the approach point, including when standing up halfway down.
    sitting = { stage: 'up', place: s.place, to: s.from, t: s.stage === 'down' ? 1 - s.t : 0 }
    useSit.setState({ seated: false })
  }
  const p = sitting.place
  switch (sitting.stage) {
    case 'down': {
      sitting.t = Math.min(1, sitting.t + dt / DOWN_S)
      const k = ease(sitting.t)
      const [fx, fz] = sitting.from
      const frame = { x: fx + (p.x - fx) * k, z: fz + (p.z - fz) * k, face: lerpAngle(sitting.face, p.yaw, k), k, h: p.h }
      if (sitting.t >= 1) sitting = { stage: 'seated', place: p, from: sitting.from }
      return frame
    }
    case 'seated':
      return { x: p.x, z: p.z, face: p.yaw, k: 1, h: p.h }
    case 'up': {
      sitting.t = Math.min(1, sitting.t + dt / UP_S)
      const k = ease(sitting.t)
      const [tx, tz] = sitting.to
      const frame = { x: p.x + (tx - p.x) * k, z: p.z + (tz - p.z) * k, face: p.yaw, k: 1 - k, h: p.h }
      if (sitting.t >= 1) leaveSeat()
      return frame
    }
  }
}
