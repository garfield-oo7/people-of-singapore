import { C, UI } from '../../lib/palette'
import type { SgSign } from './textures'
import type { MapPlace } from '../travel/target'
import { placesOf } from './places'
import type { Pt } from './osm'

export type ShopDistrict = 'raffles' | 'tanjongpagar' | 'marinabay'
export type ShopUnit = { key: string; poly: readonly Pt[]; a: Pt; b: Pt }
export type Occupant = { place: MapPlace; zh?: string }
export type TenantRef = readonly [placeId: string, zh?: string]
export type TenantRow = readonly [key: string, placeId: string, zh?: string]

export const shakeShackBay = '407926356/1/0'

export function resolveOccupant(district: ShopDistrict, [id, zh]: TenantRef): Occupant {
  const place = placesOf(district).find(p => p.id === id)
  if (!place) throw new Error(`Missing ${district} place for tenant sign: ${id}`)
  return zh === undefined ? { place } : { place, zh }
}

export function resolveOccupants(district: ShopDistrict, units: readonly ShopUnit[], tenants: readonly TenantRow[]) {
  const occupants = new Map<string, Occupant | null>(units.map(({ key }) => [key, null]))
  for (const [key, ...tenant] of tenants) occupants.set(key, resolveOccupant(district, tenant))
  return occupants
}

const fasciaFinishes: Readonly<Record<string, Omit<SgSign, 'en' | 'zh'> | undefined>> = {
  'osm:n6361799518': { bg: C.FASCIA_BLACK, fg: C.WALL_WHITE, style: 'serif' },
  'osm:n4745192785': { bg: C.SIGN_RED, fg: C.WALL_WHITE, style: 'serif' },
  'osm:n3759789268': { bg: C.WALL_WHITE, fg: C.KERB_BLACK, style: 'serif', sub: 'AUTHENTIC KOREAN BBQ' },
  'osm:n3759789270': { bg: C.SIGN_RED, fg: C.WALL_WHITE, style: 'fascia' },
  'hand:tp-gangnam-bbq': { bg: C.CONCRETE_WARM, fg: C.KERB_BLACK, style: 'fascia', sub: 'Authentic Korean cuisine' },
  'hand:tp-champion-bolo-bun': { bg: C.WALL_WHITE, fg: C.KERB_BLACK, style: 'fascia' },
}

/** Use the map name for the fascia, with the photographed finish when verified. */
export function tenantSign(occupant: Occupant | null | undefined): SgSign | null {
  if (!occupant) return null
  const { place, zh } = occupant
  const finish = fasciaFinishes[place.id] ?? { bg: UI.CREAM, fg: C.RAIL_GREEN }
  return { en: place.name, zh, ...finish }
}
