// A walk-to trip (People of SF parity): the camera flies over to the target (fly), circles it
// (hold), comes back and you walk there by yourself (walk), and the banner says FOUND (found).
// One machine for people, places and the portal; the Player drives it every frame.
import { active } from '../districts/active'
import { districtInfo, type DistrictId } from '../districts/registry'
import { approach } from '../nav'
import { bodies } from '../people/bodies'
import type { TravelTarget } from './target'

export type TripStage = 'fly' | 'hold' | 'walk' | 'found'

export type Trip = {
  target: TravelTarget
  /** The target is in this other district: walk to the portal first, then on to it after the wipe. */
  via: DistrictId | null
}

/** Seconds the camera arcs over the city to the target. */
export const FLY = 2.4
/** Seconds it circles the target before handing back to you. */
export const HOLD = 1.6
/** Seconds the FOUND banner stays up. */
export const FOUND = 2.2
/** Metres from the target that count as there. */
export const ARRIVE = 2.3
/** Seconds between path recomputes while walking. */
export const REPATH = 1.2

/**
 * The stage after this frame: `secs` into `stage`, `dist` metres from where the walk ends.
 * null ends the trip.
 */
export function nextStage(stage: TripStage, secs: number, dist: number): TripStage | null {
  switch (stage) {
    case 'fly':
      return secs > FLY ? 'hold' : 'fly'
    case 'hold':
      return secs > HOLD ? 'walk' : 'hold'
    case 'walk':
      return dist < ARRIVE ? 'found' : 'walk'
    case 'found':
      return secs > FOUND ? null : 'found'
  }
}

/** A move key during the fly-over skips straight to walking. */
export const skipStage = (stage: TripStage): TripStage => (stage === 'fly' || stage === 'hold' ? 'walk' : stage)

/** Where this district's leg of the trip ends, or undefined when the target isn't here any more. */
export function legEnd(trip: Trip): { x: number; y: number; z: number } | undefined {
  const t = trip.target
  if (trip.via || t.kind === 'portal') {
    const p = active.def.portal
    return { x: p.x, y: active.def.ground(p.x, p.z), z: p.z }
  }
  if (t.kind === 'person') return bodies.get(t.id)
  const at = approach(t.place.district, t.place.x, t.place.z)
  return at ? { x: at[0], y: active.def.ground(at[0], at[1]), z: at[1] } : undefined
}

/** The banner's kicker: a place is HEADING TO from the start, a person is LOCATING until you walk. */
export function bannerTag(trip: Trip, stage: TripStage): string {
  if (trip.via) return `TO THE PORTAL → ${districtInfo(trip.via).title}`
  if (stage === 'found') return 'FOUND'
  return trip.target.kind === 'person' && stage !== 'walk' ? 'LOCATING' : 'HEADING TO'
}
