// The contract between the city map, the points-of-interest data and the walk-to travel flow
// (People of SF parity, 2026-11-24). Three builders work against these types in parallel; change
// them only with the orchestrator.
import type { DistrictId } from '../districts/registry'

/** What a labelled place on the map is. Drives its marker style and its filter group. */
export type PlaceKind =
  | 'landmark'
  | 'transit'
  | 'park'
  | 'food'
  | 'cafe'
  | 'bar'
  | 'shop'
  | 'office'
  | 'venue'
  | 'hotel'
  | 'other'

/** A named place you can find on the map and walk to. Local metres in its district's frame. */
export type MapPlace = {
  /** Stable across regenerations, e.g. "osm:n123" or "hand:raffles-mrt-a". */
  id: string
  district: DistrictId
  /** Its real name, as on OpenStreetMap or the place itself (owner, 2026-11-24: real names on the map). */
  name: string
  kind: PlaceKind
  x: number
  z: number
  /** Face this point on arrival. Optional height above ground frames a tall landmark. */
  arrivalLookAt?: { x: number; z: number; height?: number }
  /** Bigger = shown at wider zoom. Landmarks and transit high, shops low. */
  rank: number
  /** A district landmark that belongs in the opening map view. */
  featured?: true
}

/** Where a walk-to trip is headed. */
export type TravelTarget =
  | { kind: 'person'; id: string }
  | { kind: 'place'; place: MapPlace }
  | { kind: 'portal'; to?: DistrictId }
