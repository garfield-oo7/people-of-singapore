import { WALK_RECT, type RoomDistrict } from '../../../shared/net/config'
import type { AABB } from '../layout'
import type { DistrictId } from './registry'
import type { Seat } from '../sit/seat'

// The currently loaded district. Collision, routing, footsteps, landmarks and
// people all read from here, so only one district exists at a time.

export type Surface = 'asphalt' | 'pavers' | 'grass' | 'kota' | 'sand'
export type Pose = { x: number; z: number; face: number }
export type Spot = { label: string; blurb: string; slots: [number, number, number][] }

export type DistrictDef = {
  id: RoomDistrict
  /** Legacy square half-size in metres. Movement and routing use walkRectOf. */
  bounds?: number
  colliders: AABB[]
  /** Optional sightline geometry including overhead decks and thin guardrails. */
  cameraColliders?: AABB[]
  /** Areas that have no public entrance in this window, even if a different street is close. */
  closedToTravel?: (x: number, z: number) => boolean
  ground: (x: number, z: number, feet?: number) => number
  /** Elevated pedestrian corridors, ordered from their ramp entrance to the far end. */
  footbridges?: {
    paths: readonly (readonly (readonly [number, number])[])[]
    deckAt: (x: number, z: number, feet?: number) => number
    lowerClosed: (x: number, z: number) => boolean
  }
  surface: (x: number, z: number) => Surface
  landmarks: { x: number; z: number; r: number; label: string }[]
  /** Fallback HUD sub-label when you're not near a landmark. */
  area: string
  /** Where you appear when you enter the game in this district. */
  spawn: Pose
  /** The portal ring (centre, facing) and where travellers step out of it. */
  portal: Pose
  arrival: Pose
  /** Spots people choose to hang out at (onboarding) — keyed by id. */
  spots: Record<string, Spot>
  /** Café-break spots for wandering residents. */
  breaks: Pose[]
  /** Benches, seat walls, stools and steps people sit on (each district adds their blocks to `colliders`). */
  seats?: Seat[]
  /** Positions birds sing from. */
  trees: { x: number; z: number }[]
  /** The radio the music leaks from while exploring (or none). */
  radio: [number, number, number] | null
  /** Camera orbit centre for the intro screen. */
  orbit: [number, number, number]
  /** Intro orbit radius, m (default 42); a district boxed in by towers circles closer. */
  orbitR?: number
  /** How far up you can look (the lowest look pitch, default -0.2); a district of towers lets you look up at them. */
  pitchMin?: number
  /** Initial camera tilt for a landmark close to the arrival point. */
  arrivalPitch?: number
}

export const walkRectOf = (district: DistrictDef) => WALK_RECT[district.id]

const registry = new Map<DistrictId, DistrictDef>()
export const registerDistrict = (d: DistrictDef) => registry.set(d.id, d)
export const getDistrict = (id: DistrictId) => registry.get(id)!

export const active = { def: null as unknown as DistrictDef }

const listeners = new Set<(d: DistrictDef) => void>()
export const onDistrictChange = (fn: (d: DistrictDef) => void) => (listeners.add(fn), () => listeners.delete(fn))

export function activateDistrict(id: DistrictId) {
  const d = registry.get(id)
  if (!d || active.def === d) return
  active.def = d
  listeners.forEach((fn) => fn(d))
}
