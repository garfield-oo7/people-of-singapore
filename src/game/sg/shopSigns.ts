// Map data © OpenStreetMap contributors, ODbL. The projected map layer supplies the name
// and position. Its source snapshot also holds name:zh, which the map projection omits.
import baySnapshot from '../../../scripts/osm/data/marinabay.places.json'
import rafflesSnapshot from '../../../scripts/osm/data/raffles.places.json'
import tpSnapshot from '../../../scripts/osm/data/tanjongpagar.places.json'
import { C, UI } from '../../lib/palette'
import type { SgSign } from './textures'
import type { MapPlace } from '../travel/target'
import { placeCorrections } from './placeCorrections'
import { placesOf } from './places'
import { insidePoly } from './field'
import type { Pt } from './osm'

const snapshots = { raffles: rafflesSnapshot, tanjongpagar: tpSnapshot, marinabay: baySnapshot }
export type ShopDistrict = keyof typeof snapshots
export type ShopUnit = { key: string; poly: readonly Pt[]; a: Pt; b: Pt }
export type Occupant = { place: MapPlace; zh?: string }

/** OSM level 0 is ground level. Singapore postal units and storey numbers start at 1. */
export function groundFloorShop(tags: Record<string, string | undefined>) {
  if (tags.office) return false
  if (tags.level && !/^(0|G|ground)$/i.test(tags.level.trim())) return false
  const floor = tags['addr:floor'] ?? tags.floor
  if (floor && !/^(0|0?1|G|ground|1st(?: storey| floor)?)$/i.test(floor.trim())) return false
  const units = [tags['addr:unit'], tags['addr:full'], tags['contact:addr:unit']].filter(Boolean).join(' ')
  return !/(?:#|\b)(?:B\d+|(?:0?[2-9]|[1-9]\d+))[-–]\d+/i.test(units)
}

export function joinShopUnits(district: ShopDistrict, units: ShopUnit[]) {
  const snapshot = snapshots[district]
  const tags = new Map<string, Record<string, string | undefined>>(
    snapshot.elements.map(e => ['osm:' + e.type[0] + e.id, e.tags]),
  )
  const assigned = new Map<string, Occupant>()
  const candidates = new Map<string, Occupant[]>()
  for (const place of placesOf(district)) {
    const tag = tags.get(place.id)
    if (!tag || !(tag.shop || tag.office || ['hotel', 'hostel'].includes(tag.tourism ?? '') ||
      ['bank', 'bar', 'cafe', 'clinic', 'fast_food', 'food_court', 'ice_cream', 'pub', 'restaurant'].includes(tag.amenity ?? ''))) continue
    if (!groundFloorShop(tag)) continue
    const correction = placeCorrections[place.id]
    if (correction) {
      if (correction.building !== null) assigned.set(String(correction.building), { place, zh: tag['name:zh'] })
      continue
    }
    // A point inside a terrace footprint does not identify its ground-floor tenant.
    if (district === 'tanjongpagar') continue
    const possible = units.filter(unit => {
      if (!insidePoly(place.x, place.z, unit.poly)) return false
      // A mall or office tower can contain several floors of POIs. Only assign a pin
      // directly behind one rendered street bay, never a tenant from its interior.
      const dx = unit.b[0] - unit.a[0], dz = unit.b[1] - unit.a[1]
      const t = ((place.x - unit.a[0]) * dx + (place.z - unit.a[1]) * dz) / (dx * dx + dz * dz)
      return t >= 0 && t < 1 && Math.hypot(place.x - unit.a[0] - t * dx, place.z - unit.a[1] - t * dz) <= 3
    })
    if (possible.length !== 1) continue
    const key = possible[0].key
    const list = candidates.get(key) ?? []
    list.push({ place, zh: tag['name:zh'] })
    candidates.set(key, list)
  }
  return new Map(units.map(({ key }) => {
    const matches = candidates.get(key)
    return [key, assigned.get(key) ?? (matches?.length === 1 ? matches[0] : null)] as const
  }))
}

/** All tenant lettering uses the same plain house style and the map's full name. */
export function tenantSign(occupant: Occupant | null | undefined): SgSign | null {
  return occupant ? { en: occupant.place.name, zh: occupant.zh, bg: UI.CREAM, fg: C.RAIL_GREEN } : null
}
