// What the map draws for a district, read from its OpenStreetMap snapshot and its definition, and the places it names.
import { quaySolids } from '../../../shared/net/boatQuay'
import { inWalk, WALK_RECT, type RoomDistrict, type WalkRect } from '@shared/net/config'
import { getDistrict } from '../districts/active'
import type { DistrictId } from '../districts/registry'
import type { OsmArea, OsmDistrict, Pt } from '../sg/osm'
import { coastMap } from '../sg/eastcoastpark/layout'
import { placesOf } from '../sg/places'
import { MB_OSM } from '../sg/marinabay/osm.generated'
import { marinaAreas } from '../sg/marinabay/mappedAreas'
import { RAFFLES_OSM } from '../sg/raffles/osm.generated'
import { TP_OSM } from '../sg/tanjongpagar/osm.generated'
import type { MapPlace } from '../travel/target'
import { FIXTURE_PLACES } from './fixtures'
import { reachBox, type Box } from './model'

const OSM: Partial<Record<DistrictId, OsmDistrict>> = { marinabay: { ...MB_OSM, areas: marinaAreas }, raffles: RAFFLES_OSM, tanjongpagar: TP_OSM, eastcoastpark: coastMap }

export type MapGeom = {
  id: DistrictId
  /** Where you can walk (shared/net/config.ts WALK_RECT). */
  walk: WalkRect
  /** OsmDistrict.rotation: how far the district was turned from north-up. */
  rotation: number
  reach: Box
  buildings: { poly: Pt[]; holes: Pt[][]; walk: boolean }[]
  roads: { pts: Pt[]; width: number; foot: boolean }[]
  areas: OsmArea[]
  trees: Pt[]
  portal: { x: number; z: number }
}

const FOOT = new Set(['footway', 'pedestrian'])

const touches = (pts: readonly Pt[], b: Box) => {
  let x0 = Infinity
  let x1 = -Infinity
  let z0 = Infinity
  let z1 = -Infinity
  for (const [x, z] of pts) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z))
  return x0 < b.x1 && x1 > b.x0 && z0 < b.z1 && z1 > b.z0
}

const centroid = (pts: readonly Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]

const cache = new Map<DistrictId, MapGeom>()

/** The district's drawing, cut to the walkable window plus REACH. Built once per district. */
export function geomOf(id: DistrictId): MapGeom {
  const hit = cache.get(id)
  if (hit) return hit
  const def = getDistrict(id)
  const osm = OSM[id]
  const walk = WALK_RECT[id as RoomDistrict]
  const reach = id === 'marinabay' ? { x0: walk.minX - 160, x1: 1050, z0: -490, z1: 540 } : reachBox(walk)
  const g: MapGeom = {
    id,
    walk,
    rotation: osm?.rotation ?? 0,
    reach,
    buildings: (osm?.buildings ?? [])
      .filter((b) => !(id === 'raffles' && b.id === 106193385) && b.minHeight < 2 && touches(b.poly, reach))
      .map((b) => ({ poly: b.poly, holes: b.holes ?? [], walk: inWalk(def.id, ...centroid(b.poly)) })),
    roads: (osm?.roads ?? []).filter((r) => touches(r.pts, reach)).map((r) => ({ pts: r.pts, width: r.width, foot: FOOT.has(r.kind) })),
    areas: (osm?.areas ?? []).filter((a) => touches(a.poly, reach)),
    trees: [...(osm?.trees ?? []).map((t): Pt => [t.x, t.z]), ...def.trees.map((t): Pt => [t.x, t.z])].filter(([x, z]) => touches([[x, z]], reach)),
    portal: { x: def.portal.x, z: def.portal.z },
  }
  if (id === 'raffles')
    for (const b of quaySolids) {
      g.buildings.push({
        poly: [
          [b.minX, b.minZ],
          [b.maxX, b.minZ],
          [b.maxX, b.maxZ],
          [b.minX, b.maxZ],
        ],
        holes: [],
        walk: true,
      })
    }
  cache.set(id, g)
  return g
}

const fixtures = () => process.env.NODE_ENV !== 'production' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('places') === 'fixture'

/** The district's named places: placesOf(), or in development with ?places=fixture the stand-ins. */
export function mapPlaces(id: DistrictId): readonly MapPlace[] {
  const real = placesOf(id)
  if (real.length || !fixtures()) return real
  return id === 'raffles' || id === 'tanjongpagar' ? FIXTURE_PLACES[id] : []
}
