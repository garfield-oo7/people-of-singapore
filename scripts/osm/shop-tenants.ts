// Map data © OpenStreetMap contributors, ODbL.
import baySnapshot from './data/marinabay.places.json'
import rafflesSnapshot from './data/raffles.places.json'
import tpSnapshot from './data/tanjongpagar.places.json'
import { placeCorrections } from '../../src/game/sg/placeCorrections'
import { placesOf } from '../../src/game/sg/places'
import { insidePoly } from '../../src/game/sg/field'
import { shopUnits as rafflesUnits } from '../../src/game/sg/raffles/shopLayout'
import { shopUnits as tpUnits } from '../../src/game/sg/tanjongpagar/shopLayout'
import { streetTenants } from '../../src/game/sg/tanjongpagar/tenants'
import { esplanadeShopUnits, shopUnits as bayUnits, starbucksBay } from '../../src/game/sg/marinabay/frontageLayout'
import { shakeShackBay, type Occupant, type ShopDistrict, type ShopUnit } from '../../src/game/sg/shopSigns'

const snapshots = { raffles: rafflesSnapshot, tanjongpagar: tpSnapshot, marinabay: baySnapshot }

/** OSM level 0 is ground level. Singapore postal units and storey numbers start at 1. */
export function groundFloorShop(tags: Record<string, string | undefined>) {
  if (tags.office) return false
  if (tags.level && !/^(0|G|ground)$/i.test(tags.level.trim())) return false
  const floor = tags['addr:floor'] ?? tags.floor
  if (floor && !/^(0|0?1|G|ground|1st(?: storey| floor)?)$/i.test(floor.trim())) return false
  const units = [tags['addr:unit'], tags['addr:full'], tags['contact:addr:unit']].filter(Boolean).join(' ')
  return !/(?:#|\b)(?:B\d+|(?:0?[2-9]|[1-9]\d+))[-–]\d+/i.test(units)
}

function joinShopUnits(district: ShopDistrict, units: ShopUnit[]) {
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
    if (correction?.building !== undefined) {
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

// The owner directories give the floor and unit. The pin, edge and plan give approximate
// frontage positions. There is no exact door survey for the rendered bays.
// https://www.fullertonhotels.com/the-fullerton-heritage-singapore/dining-shopping
const fullertonPins = new Map([
  ['407926390/6/0', 'osm:n5139616922'], // Palm Beach, #01-08A/09
  ['407926390/6/3', 'osm:n3157711955'], // OverEasy, #01-06
  ['407926390/4/1', 'osm:n9061703417'], // MOS Burger, #01-10
  [starbucksBay, 'osm:n6385322085'], // Starbucks, #01-04
])

// See the Level 1 Waterfront and Courtyard plan linked from the Esplanade visitor guide.
// https://www.esplanade.com/visit/visitor-guide/getting-here-and-around
// https://www.esplanade.com/visit/shop-and-dine/directory/harrys
// https://www.cityscoot.com.sg/contactus
const esplanadePins = new Map([
  ['97582570/6/0', 'osm:n7592104047'], // Harry's Esplanade, #01-05/07
  ['97582570/29/0', 'osm:n9103096118'], // City Scoot @ Esplanade, #01-18
])

const places = new Map(placesOf('marinabay').map(place => [place.id, place]))
const tagsById = new Map<string, Record<string, string | undefined>>(
  baySnapshot.elements.map(e => ['osm:' + e.type[0] + e.id, e.tags]),
)

function occupant(id: string | undefined): Occupant | null {
  if (!id) return null
  const place = places.get(id)
  const tags = tagsById.get(id)
  return place && tags && groundFloorShop(tags) ? { place, zh: tags['name:zh'] } : null
}

export function collectShopOccupants() {
  const raffles = joinShopUnits('raffles', rafflesUnits)
  const tanjongpagar = joinShopUnits('tanjongpagar', tpUnits)
  for (const { key, fascia } of streetTenants) {
    if (fascia === null) continue
    const place = placesOf('tanjongpagar').find(p => p.id === `hand:${key}`)
    if (place) tanjongpagar.set(String(fascia), { place })
  }
  // Block 6 has a board for the market as a whole.
  const marketPlace = placesOf('tanjongpagar').find(p => p.id === 'osm:w171975666')
  const market = marketPlace && {
    place: marketPlace,
    zh: tpSnapshot.elements.find(e => e.type === 'way' && e.id === 171975666)?.tags['name:zh'],
  }

  const marinabay = new Map(bayUnits.map(bay => [bay.key, occupant(fullertonPins.get(bay.key))]))
  const shakeShack = places.get('hand:mb-shake-shack')
  if (shakeShack) marinabay.set(shakeShackBay, { place: shakeShack })
  const esplanade = new Map(esplanadeShopUnits.map(bay => [bay.key, occupant(esplanadePins.get(bay.key))]))
  return { raffles, tanjongpagar, marinabay, esplanade, market }
}
