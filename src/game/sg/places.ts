// Named places per district for the city map. Stub until the points-of-interest builder fills it
// from the OSM pipeline (real names, owner 2026-11-24) plus the district's hand-placed landmarks.
import type { DistrictId } from '../districts/registry'
import type { MapPlace } from '../travel/target'

export function placesOf(_district: DistrictId): readonly MapPlace[] {
  return []
}
