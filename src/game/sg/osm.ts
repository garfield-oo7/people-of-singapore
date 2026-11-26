// The shape of a district built from OpenStreetMap (scripts/osm/ writes it, the game reads it).
// Local metres: +X east-ish, +Z south-ish, rotated so the hero street runs along Z. Origin = walkable window centre.

export type Pt = readonly [x: number, z: number]

export type BuildingKind =
  /** two to four storey terrace unit with a five-foot way */
  | 'shophouse'
  /** walk-up block, hotel, office podium */
  | 'block'
  /** HDB slab or office tower */
  | 'tower'
  /** hawker centre / market */
  | 'hawker'
  /** open-sided pavilion or shelter roof */
  | 'pavilion'

export type OsmBuilding = {
  /** OSM way id */
  id: number
  kind: BuildingKind
  levels: number
  /** metres above ground to the eaves / roof */
  height: number
  /** metres: a building:part that starts above the ground */
  minHeight: number
  street: string | null
  /** addr:housenumber */
  no: string | null
  /** simplified footprint, counter-clockwise seen from above (+Y), no repeated last point */
  poly: Pt[]
  /** courtyards cut out of a multipolygon's footprint, clockwise */
  holes?: Pt[][]
  /** building:colour, as #rrggbb */
  colour?: string
}

export type RoadKind = 'primary' | 'secondary' | 'tertiary' | 'residential' | 'service' | 'pedestrian' | 'footway' | 'cycleway'

export type OsmRoad = {
  id: number
  kind: RoadKind
  name: string | null
  /** carriageway width, kerb to kerb (m) */
  width: number
  lanes: number
  oneway: boolean
  /** back lane behind a shophouse row */
  alley: boolean
  pts: Pt[]
}

export type OsmPoint = { id: number; x: number; z: number }
export type OsmBusStop = OsmPoint & { ref: string | null; name: string | null }
export type OsmEntrance = OsmPoint & { ref: string | null; station: string | null }
export type OsmCrossing = OsmPoint & { kind: 'zebra' | 'signals' | 'plain' }
export type OsmArea = { id: number; kind: 'park' | 'grass' | 'water'; poly: Pt[] }

/**
 * A named place for the city map, from the places snapshot: its real name, businesses included
 * (owner, 2026-11-24). Nothing in the 3D world reads it, and no sign paints it.
 */
export type OsmPlace = {
  /** element type and id: "n123", "w45", "r6" */
  id: string
  name: string
  /** the tag that classifies it, as "key=value" ("amenity=cafe", "railway=station") */
  cls: string
  /** it has a Wikidata entry */
  notable?: true
  /** where it stands; a way or relation at the mean of its nodes */
  x: number
  z: number
}

export type OsmDistrict = {
  /** "© OpenStreetMap contributors, ODbL" */
  attribution: string
  /** Overpass timestamp_osm_base of the snapshot */
  snapshot: string
  origin: { lat: number; lon: number }
  /** radians the map was turned so the hero street runs along Z */
  rotation: number
  buildings: OsmBuilding[]
  roads: OsmRoad[]
  trees: OsmPoint[]
  busStops: OsmBusStop[]
  entrances: OsmEntrance[]
  crossings: OsmCrossing[]
  lamps: OsmPoint[]
  signals: OsmPoint[]
  areas: OsmArea[]
}

/** A district's named places (scripts/osm/ writes <district>/places.generated.ts), in the frame of its OsmDistrict. */
export type OsmPlaces = {
  attribution: string
  /** Overpass timestamp_osm_base of the places snapshot */
  snapshot: string
  places: OsmPlace[]
}
