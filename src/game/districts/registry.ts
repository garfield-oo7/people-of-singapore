import { C } from '@/lib/palette'
import { DEFAULT_DISTRICT, ROOM_DISTRICTS, type RoomDistrict } from '@shared/net/config'

// The districts of the city (CLAUDE.md Phase 6). Built one at a time —
// unbuilt districts show as "coming soon" at the portal.

export type DistrictId = RoomDistrict | 'onenorth'

export type DistrictInfo = {
  id: DistrictId
  /** Matches a profile's `location`. */
  name: string
  title: string
  /** The name in Chinese, for the portal and travel cards. */
  zh: string
  identity: string
  accent: string
  built: boolean
}

export const DISTRICTS: DistrictInfo[] = [
  { id: 'marinabay', name: 'Marina Bay', title: 'MARINA BAY', zh: '滨海湾', identity: 'Merlion Park · Waterfront', accent: '#478B88', built: true },
  { id: 'tanjongpagar', name: 'Tanjong Pagar', title: 'TANJONG PAGAR', zh: '丹戎巴葛', identity: 'Startup · Design · Founder district', accent: C.FLAME, built: true },
  { id: 'eastcoastpark', name: 'East Coast Park', title: 'EAST COAST PARK', zh: '东海岸公园', identity: 'Marine Cove · Raintree Cove · Seafront', accent: '#387F76', built: true },
  { id: 'sentosa', name: 'Sentosa', title: 'SENTOSA', zh: '圣淘沙', identity: 'Palawan Beach · Suspension Bridge', accent: '#00A697', built: true },
  { id: 'joochiat', name: 'Joo Chiat', title: 'JOO CHIAT', zh: '如切', identity: 'Koon Seng Road · Shophouses', accent: '#CE796D', built: true },
  { id: 'tiongbahru', name: 'Tiong Bahru', title: 'TIONG BAHRU', zh: '中峇鲁', identity: 'Market · Streamline Moderne', accent: '#1F8A70', built: true },
  { id: 'onenorth', name: 'one-north', title: 'ONE-NORTH', zh: '纬壹', identity: 'Tech · Research district', accent: C.BMTC_BLUE, built: false },
  { id: 'kampongglam', name: 'Kampong Glam', title: 'KAMPONG GELAM', zh: '甘榜格南', identity: 'Sultan Mosque · Haji Lane', accent: C.TERRACOTTA, built: true },
  { id: 'raffles', name: 'Raffles Place', title: 'RAFFLES PLACE', zh: '莱佛士坊', identity: 'Finance · Enterprise district', accent: '#3E5C8A', built: true },
]

export const districtInfo = (id: DistrictId) => DISTRICTS.find((d) => d.id === id)!

/** A district with a room, i.e. one you can travel to. */
export const isRoomDistrict = (id: DistrictId): id is RoomDistrict => ROOM_DISTRICTS.some((r) => r === id)

/** The travel card photo for each built district (public/ui). */
export const DISTRICT_PHOTO: Record<RoomDistrict, string> = {
  raffles: '/ui/raffles-still.webp',
  tanjongpagar: '/ui/tanjongpagar-portal.webp',
  marinabay: '/ui/marinabay-portal.webp',
  eastcoastpark: '/ui/eastcoastpark-portal.webp',
  kampongglam: '/ui/kampongglam-portal.webp',
  joochiat: '/ui/joochiat-portal.webp',
  tiongbahru: '/ui/tiongbahru-portal.webp',
  sentosa: '/ui/sentosa-portal.webp',
}

/** The default district (Raffles Place): shared/net/config.ts holds it, so the room server agrees. */
export { DEFAULT_DISTRICT }
export const defaultDistrict = () => districtInfo(DEFAULT_DISTRICT)

/** Where a guest starts: the built district named by ?district=, else the default (the game is client-only). */
export const START_DISTRICT: DistrictId =
  DISTRICTS.find((d) => d.built && typeof window !== 'undefined' && d.id === new URLSearchParams(window.location.search).get('district'))?.id ?? DEFAULT_DISTRICT

// Names and titles share one namespace. The first district wins either spelling.
const byName = new Map<string, DistrictInfo>()
let indexed: { district: DistrictInfo; name: string; title: string }[] = []

function rebuildNames() {
  byName.clear()
  indexed = DISTRICTS.map(district => {
    const { name, title } = district
    for (const key of [name.toLowerCase(), title.toLowerCase()]) {
      if (!byName.has(key)) byName.set(key, district)
    }
    return { district, name, title }
  })
}

function byLocation(location: string) {
  // DISTRICTS is mutable. Check order, replacements and in-place edits without folding every alias again.
  if (indexed.length !== DISTRICTS.length || indexed.some(({ district, name, title }, i) =>
    district !== DISTRICTS[i] || name !== district.name || title !== district.title
  )) rebuildNames()
  return byName.get(location.trim().toLowerCase())
}

/** Where a person lives in the game. Unknown / legacy locations count as the default district. */
export function districtOfLocation(location: string): DistrictInfo {
  return byLocation(location) ?? defaultDistrict()
}

/**
 * Where someone says they are. profiles.location is one text field (≤ 40): a district's name, another
 * area of Singapore as typed ("Bishan"), or another city with a leading "@" ("@Kuala Lumpur"). Anything
 * that isn't a built district visits the default district.
 */
export type PlaceKind = 'district' | 'local' | 'city'
export const CITY_MARK = '@'

export function placeKind(location: string): PlaceKind {
  if (location.startsWith(CITY_MARK)) return 'city'
  return byLocation(location) ? 'district' : 'local'
}

/** The place as typed, without the city mark. */
export const placeName = (location: string) => (location.startsWith(CITY_MARK) ? location.slice(1) : location)

/** For display: "Bishan, Singapore" · "Kuala Lumpur". */
export const placeLabel = (location: string) =>
  placeKind(location) === 'city' ? placeName(location) : `${placeName(location)}, Singapore`

/** The district a person actually appears in right now (visitors stay in the default district). */
export function homeDistrict(location: string): DistrictId {
  const d = districtOfLocation(location)
  return d.built ? d.id : DEFAULT_DISTRICT
}

/** Sample visitors keep their stated neighbourhood on their profile. */
export function sceneDistrict(p: { location: string; visiting?: RoomDistrict }): DistrictId {
  return p.visiting ?? homeDistrict(p.location)
}
