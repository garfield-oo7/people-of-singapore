import { active, type DistrictDef } from '../districts/active'
import { bodies } from '../people/bodies'
import { placesOn, standPoint, type Place } from './places'

// Who sits where. A place is taken when this browser has claimed it (you, or a resident it animates is on
// its way there or sitting) or when anyone else stands within TAKEN_R of it (a live member sitting there).

const TAKEN_R = 0.35

const byDistrict = new WeakMap<DistrictDef, Place[]>()
/** Every place to sit in a district. */
export function placesIn(d: DistrictDef = active.def): Place[] {
  let list = byDistrict.get(d)
  if (!list) byDistrict.set(d, (list = (d.seats ?? []).flatMap(placesOn)))
  return list
}

const stands = new WeakMap<Place, [number, number] | null>()
/** Where you stand to sit at a place in the active district, and where you get up to. */
export function standOf(p: Place): [number, number] | null {
  if (!stands.has(p)) stands.set(p, standPoint(p, active.def.colliders))
  return stands.get(p)!
}

const claims = new Map<Place, unknown>()
export const claim = (p: Place, who: unknown) => void claims.set(p, who)
export function release(who: unknown) {
  for (const [p, w] of claims) if (w === who) claims.delete(p)
}

/** Free for `who`: nobody else claimed it and nobody else is sitting on it. */
export function isFree(p: Place, who: unknown) {
  const held = claims.get(p)
  if (held !== undefined && held !== who) return false
  for (const [id, b] of bodies) if (id !== 'portal' && Math.hypot(b.x - p.x, b.z - p.z) < TAKEN_R) return false
  return standOf(p) !== null
}

/** The nearest free place within `range` of (x, z). */
export function nearestFree(x: number, z: number, range: number, who: unknown): { place: Place; d: number } | null {
  let best: { place: Place; d: number } | null = null
  for (const p of placesIn()) {
    const d = Math.hypot(p.x - x, p.z - z)
    if (d <= range && (!best || d < best.d) && isFree(p, who)) best = { place: p, d }
  }
  return best
}

/** The place someone at (x, z) is sitting on, if any (for live members, whose seat height isn't sent). */
export function placeAt(x: number, z: number): Place | null {
  for (const p of placesIn()) if (Math.hypot(p.x - x, p.z - z) < 0.1) return p
  return null
}

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  ;(window as unknown as { __sit?: unknown }).__sit = { places: () => placesIn().map((p) => ({ ...p, stand: standOf(p), free: isFree(p, null) })) }
}
