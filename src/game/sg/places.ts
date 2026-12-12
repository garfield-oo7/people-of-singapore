// Named places per district for the city map and walk-to travel: every place OpenStreetMap names in
// the district's mapped extent (real names, businesses included, owner 2026-11-24), plus the places
// the district builds by hand, which stand where the 3D world draws them.
import type { DistrictId } from '../districts/registry'
import type { MapPlace, PlaceKind } from '../travel/target'
import { placeCorrections } from './placeCorrections'
import { insidePoly } from './field'
import { destinations as coastDestinations } from './eastcoastpark/layout'
import { destinations as kampongglam } from './kampongglam/layout'
import { destinations as joochiat } from './joochiat/layout'
import { destinations as tiongbahru } from './tiongbahru/layout'
import { destinations as sentosaDestinations } from './sentosa/layout'
import { TP_OSM } from './tanjongpagar/osm.generated'
import type { OsmPlaces } from './osm'
import { quayDestination } from '../../../shared/net/boatQuay'
import { pavilions, progress } from './raffles/layout'
import { FOUNTAIN, parkSign } from './marinabay/layout'
import { museumCentre } from './marinabay/museum'
import { brewerkz, jypsy, jypsyStep, shakeDoor, terracePoint } from './marinabay/terraceLayout'
import { MB_PLACES } from './marinabay/places.generated'
import { RAFFLES_PLACES } from './raffles/places.generated'
import { VOID_CORE, VOID_DECK } from './tanjongpagar/layout'
import { streetTenants } from './tanjongpagar/tenants'
import { TP_PLACES } from './tanjongpagar/places.generated'

const OSM: Partial<Record<DistrictId, OsmPlaces>> = { marinabay: MB_PLACES, raffles: RAFFLES_PLACES, tanjongpagar: TP_PLACES }

const featuredPlaces: Partial<Record<DistrictId, readonly string[]>> = {
  raffles: [
    'n6954896685', 'w171999293', 'w106193385', 'w106193390', 'raffles-uob-atrium', 'w171999341', 'w171999336', 'w171999284',
    'w172915346', 'w46595418', 'w694047464', 'w172916311', 'w171999304',
  ],
  tanjongpagar: ['n1931861592', 'w171975666', 'n4302905878', 'w393100849', 'n4302906353'],
  marinabay: ['n4302905987', 'r14314416', 'w97582570', 'w46595395'],
}

function feature(district: DistrictId, id: string): Pick<MapPlace, 'featured' | 'rank'> | undefined {
  const index = featuredPlaces[district]?.indexOf(id) ?? -1
  if (index >= 0) return { featured: true, rank: 120 - index }
}

const [jypsyStopX, jypsyStopZ] = terracePoint(jypsy, 1.5, 3.5)
const [jypsyStepX, jypsyStepZ] = terracePoint(jypsy, jypsyStep.x, jypsyStep.z)
const marinaEntrances: Record<string, Pick<MapPlace, 'x' | 'z' | 'arrivalLookAt'> | undefined> = {
  w687917300: { x: parkSign[0] - 4, z: parkSign[1], arrivalLookAt: { x: parkSign[0], z: parkSign[1] } },
  n9061690317: { x: -61.88, z: 195.33, arrivalLookAt: { x: brewerkz.x, z: brewerkz.z } },
  n6385322085: { x: -46.89, z: 139.05, arrivalLookAt: { x: -48.78, z: 138.36 } },
}

type Class = readonly [kind: PlaceKind, rank: number]

/** What each OSM class is on the map and how early it shows. A key alone matches any value. */
const CLASSES: Record<string, Class> = {
  'railway=station': ['transit', 95],
  'railway=subway_entrance': ['transit', 70],
  'highway=bus_stop': ['transit', 35],
  'leisure=park': ['park', 80],
  'leisure=garden': ['park', 65],
  'leisure=nature_reserve': ['park', 65],
  'leisure=playground': ['park', 45],
  leisure: ['venue', 35],
  'amenity=marketplace': ['food', 85],
  'amenity=food_court': ['food', 45],
  'amenity=restaurant': ['food', 30],
  'amenity=fast_food': ['food', 25],
  'amenity=ice_cream': ['food', 25],
  'amenity=cafe': ['cafe', 30],
  'shop=coffee': ['cafe', 25],
  'shop=tea': ['cafe', 25],
  'shop=bakery': ['cafe', 25],
  'shop=pastry': ['cafe', 25],
  'amenity=bar': ['bar', 30],
  'amenity=pub': ['bar', 30],
  'amenity=biergarten': ['bar', 30],
  'amenity=nightclub': ['bar', 30],
  'tourism=hotel': ['hotel', 50],
  'tourism=hostel': ['hotel', 35],
  'tourism=guest_house': ['hotel', 35],
  'tourism=motel': ['hotel', 35],
  'tourism=apartment': ['hotel', 35],
  tourism: ['other', 30],
  'tourism=attraction': ['landmark', 75],
  'tourism=viewpoint': ['landmark', 60],
  'tourism=artwork': ['landmark', 55],
  'tourism=museum': ['venue', 70],
  'tourism=gallery': ['venue', 50],
  historic: ['landmark', 60],
  'amenity=place_of_worship': ['venue', 60],
  'amenity=theatre': ['venue', 60],
  'amenity=cinema': ['venue', 55],
  'amenity=arts_centre': ['venue', 55],
  'amenity=events_venue': ['venue', 45],
  'amenity=conference_centre': ['venue', 45],
  'amenity=community_centre': ['venue', 45],
  'amenity=library': ['venue', 50],
  'amenity=bank': ['office', 25],
  amenity: ['other', 20],
  'shop=mall': ['shop', 55],
  shop: ['shop', 20],
  office: ['office', 20],
  'building=hotel': ['hotel', 50],
  building: ['landmark', 55],
}

/** Food centres (hawker centres, markets) are landmarks; a coffee shop tagged food_court is not. */
const FOOD_CENTRE = /hawker|food cent|market|lau pa sat/i

/** A place's kind and rank from its OSM class. On Wikidata ranks it higher. */
export function classify(cls: string, name: string, notable = false): { kind: PlaceKind; rank: number } {
  const [kind, rank] =
    cls === 'amenity=food_court' && FOOD_CENTRE.test(name) ? (['food', 85] as const) : (CLASSES[cls] ?? CLASSES[cls.split('=')[0]] ?? ['other', 15])
  return { kind, rank: rank + (notable ? 10 : 0) }
}

type HandPlace = Omit<MapPlace, 'id' | 'district'> & { key: string }

/**
 * An MRT exit is its entrance: the porch at the top of the pavilion's steps (Pavilion.tsx, local +z).
 * The walk there stops on the steps in front, not beside the pavilion's long blank wall.
 */
const PORCH = 9
const porch = (p: { x: number; z: number; yaw: number }) => ({ x: p.x + Math.sin(p.yaw) * PORCH, z: p.z + Math.cos(p.yaw) * PORCH })

type Stop = Pick<HandPlace, 'key' | 'name' | 'x' | 'z'> & Partial<Pick<HandPlace, 'kind' | 'rank' | 'arrivalLookAt'>>
const districtStops: Partial<Record<DistrictId, readonly Stop[]>> = {
  kampongglam, joochiat, tiongbahru, sentosa: sentosaDestinations, eastcoastpark: coastDestinations,
}

/**
 * Places the district builds by hand, where the 3D world draws them. Each stands in for any OSM
 * place of the same name nearby. Invented names (the kopitiams on signs) and the portal are not places.
 */
function hand(district: DistrictId): HandPlace[] {
  const stops = districtStops[district]
  if (stops) return stops.map(p => ({
    ...p,
    kind: p.kind ?? (district === 'eastcoastpark' ? 'park' : 'landmark'),
    rank: p.rank ?? 95,
    ...(p.rank == null ? { featured: true as const } : {}),
  }))
  if (district === 'marinabay') {
    const landmarks = ['w182819157', 'n6283080658', 'n4302905987', 'r14314416', 'w97582570', 'r18007977', 'w230082125']
    const mapped = landmarks.map(key => {
      const p = MB_PLACES.places.find(place => place.id === key)!
      const { x, z } = key === 'r14314416' ? museumCentre : p
      const view = key === 'w182819157'
        ? { x: -5, z: -11, arrivalLookAt: { x: FOUNTAIN[0], z: FOUNTAIN[1], height: 4.3 } }
        : { x, z }
      return { key, name: p.name, kind: 'landmark' as const, rank: 100, ...view, ...feature(district, key) }
    })
    return [
      ...mapped,
      { key: 'mb-shake-shack', name: 'Shake Shack', kind: 'food', rank: 30, x: -44.1, z: 96.4, arrivalLookAt: { x: shakeDoor.x, z: shakeDoor.z } },
      { key: 'mb-jypsy', name: 'Jypsy', kind: 'food', rank: 30, x: jypsyStopX, z: jypsyStopZ, arrivalLookAt: { x: jypsyStepX, z: jypsyStepZ } },
      { key: 'mb-jubilee', name: 'Jubilee Bridge', kind: 'landmark', rank: 96, x: -12.89, z: -109.61 },
      { key: 'mb-esplanade-waterfront', name: 'Esplanade Waterfront', kind: 'landmark', rank: 94, x: 58.08, z: -244.45 },
      { key: 'mb-fullerton-promenade', name: 'One Fullerton Promenade', kind: 'landmark', rank: 92, x: -52, z: 183 },
    ]
  }
  if (district === 'raffles')
    return [
      ...pavilions.map((p) => ({ key: `raffles-mrt-${p.ref.toLowerCase()}`, name: `Raffles Place (EWL/NSL) Exit ${p.ref}`, kind: 'transit' as const, rank: 70, ...porch(p) })),
      { key: 'raffles-park', name: 'Raffles Place Park', kind: 'park', rank: 80, x: -2, z: 1 },
      { key: 'raffles-change-alley', name: 'Change Alley', kind: 'landmark', rank: 112, x: 18, z: -12 },
      { key: 'raffles-28-boat-quay', name: '28 Boat Quay', kind: 'landmark', rank: 115, featured: true, x: quayDestination[0], z: quayDestination[1] },
      // UOB Art & Wellness Trail places the atrium by Homage to Newton, on the Chulia Street side.
      { key: 'raffles-uob-atrium', name: 'UOB Plaza Atrium', kind: 'landmark', rank: 109, x: -111, z: -120, ...feature(district, 'raffles-uob-atrium') },
    ]
  if (district === 'tanjongpagar')
    return [
      ...streetTenants.map(({ key, name, kind, x, z }) => ({ key, name, kind, x, z, rank: 30 })),
      { key: 'tp-yan-kit-view', name: 'Pinnacle view from Yan Kit Road', kind: 'landmark', rank: 85, x: -89, z: 46 },
      { key: 'tp-void-deck', name: VOID_DECK.no ? `Blk ${VOID_DECK.no} Tanjong Pagar Plaza` : 'Tanjong Pagar Plaza', kind: 'landmark', rank: 114, featured: true, x: VOID_CORE[0], z: VOID_CORE[1] },
    ]
  return []
}

/** A hand place stands in for an OSM place of its name this close; two OSM places of one name this close are one. */
const HAND_R = 150
const SAME_R = 50

const norm = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim()
const r2 = (v: number) => Math.round(v * 100) / 100

function build(district: DistrictId): MapPlace[] {
  const out: MapPlace[] = hand(district).map(({ key, ...p }) => ({ id: `hand:${key}`, district, ...p, x: r2(p.x), z: r2(p.z) }))
  const osm = (OSM[district]?.places ?? []).flatMap(p => {
    const id = `osm:${p.id}`
    const correction = placeCorrections[id]
    if (correction?.closed) return []
    const name = correction?.name ?? p.name
    // Route to the public entrance when the building centre is inaccessible.
    const door = entrances[district]?.[p.id]
    let { x, z } = door ?? p
    const unit = district === 'tanjongpagar' && correction?.building
      ? TP_OSM.buildings.find(b => b.id === correction.building) : undefined
    if (correction?.entrance) [x, z] = correction.entrance
    else if (unit && !insidePoly(x, z, unit.poly)) {
      x = r2(unit.poly.reduce((sum, v) => sum + v[0], 0) / unit.poly.length)
      z = r2(unit.poly.reduce((sum, v) => sum + v[1], 0) / unit.poly.length)
    }
    return [{ id, district, name, ...classify(p.cls, name, p.notable), ...feature(district, p.id), ...door, x, z }]
  })
  // the most prominent of a name wins, so a hawker centre's node and its building way show once
  osm.sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1))
  const byName = new Map<string, MapPlace[]>()
  function matches(name: string) {
    const key = norm(name)
    let places = byName.get(key)
    if (!places) byName.set(key, (places = []))
    return places
  }
  for (const p of out) matches(p.name).push(p)
  for (const p of osm) {
    const nearby = matches(p.name)
    if (nearby.some(q => Math.hypot(q.x - p.x, q.z - p.z) < (q.id.startsWith('hand:') ? HAND_R : SAME_R))) continue
    nearby.push(p)
    out.push(p)
  }
  // plain code-unit order, the same in every browser
  const before = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return out.sort((a, b) => b.rank - a.rank || before(a.name, b.name) || before(a.id, b.id))
}

const rafflesEntrances: typeof marinaEntrances = {
  n6954896685: { x: progress.x, z: progress.z + 9, arrivalLookAt: { x: progress.x, z: progress.z, height: 4.9 } },
  w106193388: { x: 28.2, z: -1.35 }, // BNI Tower, park-side lobby
  n3756952871: { x: -165.8, z: -192 }, // Harry’s
  n3980085399: { x: -158.8, z: -182.6 }, // The Penny Black
  n4869130651: { x: -102.6, z: -126 }, // the glazed lobby entrance
  w106193385: { x: -110, z: -139 }, // UOB Plaza
}
const entrances: Partial<Record<DistrictId, typeof marinaEntrances>> = {
  marinabay: marinaEntrances,
  raffles: rafflesEntrances,
  tanjongpagar: {
    w171975666: { x: -14, z: 103, arrivalLookAt: { x: -23.48, z: 101.88, height: 5.55 } },
  },
}

const cache = new Map<DistrictId, readonly MapPlace[]>()

/** Every named place in the district, most prominent first. Local metres in the district's frame. */
export function placesOf(district: DistrictId): readonly MapPlace[] {
  let list = cache.get(district)
  if (!list) cache.set(district, (list = build(district)))
  return list
}
