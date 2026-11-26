// Singapore districts from OpenStreetMap → src/game/sg/<district>/osm.generated.ts
//
//   node scripts/osm/build.ts                        rebuild every district from its committed snapshot
//   node scripts/osm/build.ts raffles                rebuild one
//   node scripts/osm/build.ts raffles --refresh      fetch a fresh snapshot first (Overpass, then the OSM API)
//   node scripts/osm/build.ts raffles --raw f.json   take a saved Overpass JSON response (or a snapshot, to strip
//                                                    it again) as the district's snapshot
//   node scripts/osm/build.ts raffles --places       fetch a fresh places snapshot first (same chain)
//   node scripts/osm/build.ts --check                fail if a generated module differs from what its snapshots make
//
// The game never fetches: it imports the generated modules, so a rebuild is reproducible offline.
// Two snapshots per district, each with its own module:
// - <id>.snapshot.json → osm.generated.ts, the 3D world: only the tags the game uses, and names only for
//   streets, parks and MRT exits (no business names, so no bank or brand reaches a sign).
// - <id>.places.json → places.generated.ts, the city map's named places: real names, businesses included
//   (owner, 2026-11-24), plus the tags that classify a place. The 3D world never reads it.
// Data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).

import { setDefaultResultOrder } from 'node:dns'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { BuildingKind, OsmArea, OsmBuilding, OsmBusStop, OsmCrossing, OsmDistrict, OsmEntrance, OsmPlace, OsmPlaces, OsmPoint, OsmRoad, Pt, RoadKind } from '../../src/game/sg/osm'
import type { Way } from '../../src/game/traffic/lanes'
import { marinaBayWays, rafflesWays, tanjongPagarWays } from '../../src/game/traffic/ways.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

// The snapshots describe these stacked volumes with overlapping wall heights.
const BUILDING_JOINTS = [
  { lower: 939684168, upper: 46595418, at: 'lower roof' }, // Singapore Land Tower and its podium
  { lower: 1075240988, upper: 1075553558, at: 'upper base' },
  { lower: 1225155467, upper: 1225155468, at: 'upper base' },
] as const

// --- the districts --------------------------------------------------------------------------

type District = {
  id: string
  /** the generated module's export */
  constName: string
  /** south, west, north, east */
  bbox: readonly [number, number, number, number]
  /** projection origin */
  origin: { lat: number; lon: number }
  /** the walkable window's centre in projected metres (east, south); the local origin */
  window: { x: number; z: number }
  /** the street the map turns so its run through the window points along +Z (or none: north stays -Z) */
  hero: { name: string; r: number } | null
  /** with no hero street: the compass bearing (degrees) the map turns to point along -Z, where the first camera looks */
  bearing?: number
  /** keep buildings, points and areas within this radius of the window (m), roads within `roadR`; further out is haze */
  keepR: number
  roadR: number
  /**
   * Kerb-to-kerb widths measured from the frontage gaps the script prints (see `frontage`),
   * where the lane count alone gives a street that is too narrow or too wide. Keyed by OSM way id.
   */
  widths: Record<number, number>
  /** names to drop even on a street or stop: footways and stops named after a mall, hotel, bank or attraction */
  brands?: RegExp
  /** `water=*` kinds of `natural=water` relations to draw (default: rivers) */
  water?: readonly string[]
}

const waterKinds = (d: District) => d.water ?? ['river']

const DISTRICTS: District[] = [
  {
    id: 'tanjongpagar',
    constName: 'TP_OSM',
    // the conservation area plus a ring for the skyline (the Pinnacle, Guoco)
    bbox: [1.2752, 103.8392, 1.2818, 103.8486],
    // the centre of the Tanjong Pagar conservation area
    origin: { lat: 1.27875, lon: 103.84375 },
    // Tanjong Pagar Road between bus stops 05421 and 05429
    window: { x: -17, z: 138 },
    hero: { name: 'Tanjong Pagar Road', r: 32 },
    keepR: 420,
    roadR: 320,
    widths: {},
  },
  {
    id: 'raffles',
    constName: 'RAFFLES_OSM',
    // Raffles Place, its towers, and Boat Quay on the Singapore River
    bbox: [1.2825, 103.848, 1.2875, 103.8535],
    // Raffles Place park, between MRT exits A and B
    origin: { lat: 1.28428, lon: 103.85151 },
    window: { x: 0, z: 0 },
    hero: null,
    // far enough to keep Boat Quay's whole row on the river
    keepR: 530,
    roadR: 530,
    widths: {},
  },
  {
    id: 'marinabay',
    constName: 'MB_OSM',
    // Merlion Park, the bay, the Esplanade across the river mouth and the hotel towers on the far shore
    bbox: [1.28, 103.85, 1.292, 103.864],
    // the Merlion statue (the centroid of its footprint, way 182819157)
    origin: { lat: 1.2868, lon: 103.85445 },
    // the promenade behind and south of the statue
    window: { x: 0, z: 0 },
    hero: null,
    // Keep the skyline, fountain and spawn camera in east/south metres.
    bearing: 0,
    // far enough for the hotel towers (~780 m) and the CBD skyline behind the park
    keepR: 1350,
    roadR: 1350,
    widths: {},
    brands: /OCBC|CityLink|Sands|MBS|OUE|Ritz|Float|Marina Square|Flyer|Mall|Theatre|Financial Centre|One Raffles Quay|Bayside|Terminal|Drop Off/i,
    // the bay is Marina Reservoir
    water: ['river', 'reservoir', 'lake'],
  },
]

const query = (d: District) => `[out:json][timeout:120][bbox:${d.bbox.join(',')}];
(
  way["building"];
  way["building:part"];
  relation["building"]["type"="multipolygon"];
  way["highway"];
  node["natural"="tree"];
  node["highway"="bus_stop"];
  node["railway"="subway_entrance"];
  node["highway"~"^(crossing|street_lamp|traffic_signals)$"];
  way["leisure"="park"];
  way["landuse"="grass"];
  relation["natural"="water"]["water"~"^(${waterKinds(d).join('|')})$"];
);
out body;
>;
out skel qt;`

// tags the game uses; everything else (shop names, phones, websites) is dropped before saving
const KEEP_TAGS = new Set([
  'building', 'building:part', 'building:levels', 'building:min_level', 'building:colour', 'height', 'min_height', 'addr:street', 'addr:housenumber',
  'amenity', 'highway', 'lanes', 'width', 'oneway', 'service', 'footway', 'tunnel', 'layer', 'area', 'location', 'indoor',
  'natural', 'water', 'railway', 'ref', 'asset_ref', 'leisure', 'landuse', 'type', 'crossing', 'crossing_ref',
])
/**
 * Names are kept only for streets, parks and MRT exits. A bus stop keeps its name only when it is named
 * after a street ("After Craig Road"); many are named after the tower beside them, often a bank's.
 */
const keepsName = (t: Tags, streets: Set<string>) =>
  t.highway === 'bus_stop' ? [...streets].some((s) => t.name.includes(s)) : !!(t.highway || t.railway || t.leisure === 'park')

// --- the places layer: named points of interest for the city map ------------------------------

const placesQuery = (d: District) => `[out:json][timeout:120][bbox:${d.bbox.join(',')}];
(
  nwr["name"]["amenity"];
  nwr["name"]["shop"];
  nwr["name"]["office"];
  nwr["name"]["tourism"];
  nwr["name"]["leisure"];
  nwr["name"]["historic"];
  nwr["name"]["railway"~"^(station|subway_entrance)$"];
  nwr["name"]["public_transport"="station"];
  node["name"]["highway"="bus_stop"];
  nwr["name"]["building"];
);
out body;
>;
out skel qt;`

/** The tags a place keeps: its names, what it is, and what makes a building notable. */
const PLACE_TAGS = new Set([
  'name', 'name:zh', 'amenity', 'shop', 'office', 'tourism', 'leisure', 'historic', 'railway', 'public_transport', 'highway', 'ref',
  'building', 'building:levels', 'height', 'heritage', 'wikidata',
])
/** Mapped with a name, but not somewhere you'd meet: parking, street furniture, taxi stands. */
const NOT_PLACES = new Set([
  'amenity=atm', 'amenity=bench', 'amenity=bicycle_parking', 'amenity=charging_station', 'amenity=clock', 'amenity=drinking_water', 'amenity=loading_dock',
  'amenity=motorcycle_parking', 'amenity=parking', 'amenity=parking_entrance', 'amenity=parking_space', 'amenity=post_box', 'amenity=recycling',
  'amenity=shelter', 'amenity=taxi', 'amenity=telephone', 'amenity=toilets', 'amenity=vending_machine', 'amenity=waste_basket', 'amenity=waste_disposal',
  'shop=vacant', 'tourism=information', 'leisure=swimming_pool', 'leisure=pitch', 'leisure=track',
])
/** A named building is a place when it is notable: on Wikidata, heritage-listed, or a tower. */
const notableBuilding = (t: Tags) => !!(t.wikidata || t.heritage) || (num(t.height) ?? 0) >= 30 || (num(t['building:levels']) ?? 0) >= 8
/** What a named element is, as "key=value", most specific tag first; null when it is not a place. */
function placeClass(t: Tags): string | null {
  if (!t.name) return null
  if (t.railway === 'station' || t.railway === 'subway_entrance') return `railway=${t.railway}`
  if (t.public_transport === 'station') return 'railway=station'
  if (t.highway === 'bus_stop') return 'highway=bus_stop'
  for (const k of ['amenity', 'tourism', 'historic', 'leisure', 'shop', 'office']) if (t[k] && !NOT_PLACES.has(`${k}=${t[k]}`)) return `${k}=${t[k]}`
  if (t.building && t.building !== 'no' && notableBuilding(t)) return `building=${t.building}`
  return null
}

type Tags = Record<string, string>
type El =
  | { type: 'node'; id: number; lat: number; lon: number; tags?: Tags }
  | { type: 'way'; id: number; nodes: number[]; tags?: Tags }
  | { type: 'relation'; id: number; members: { type: string; ref: number; role: string }[]; tags?: Tags }
type Snapshot = { timestamp: string; elements: El[] }
/** A place stands at one point: a way or relation at the mean of its nodes. */
type PlaceEl = { type: El['type']; id: number; lat: number; lon: number; tags: Tags }
type PlacesSnapshot = { timestamp: string; elements: PlaceEl[] }
type Raw = { timestamp: string; elements: El[] }

const snapshotPath = (d: District) => join(ROOT, `scripts/osm/data/${d.id}.snapshot.json`)
const placesPath = (d: District) => join(ROOT, `scripts/osm/data/${d.id}.places.json`)
const outPath = (d: District) => join(ROOT, `src/game/sg/${d.id}/osm.generated.ts`)
const placesOutPath = (d: District) => join(ROOT, `src/game/sg/${d.id}/places.generated.ts`)

const trafficWays: Record<string, Record<string, readonly Way[]>> = {
  raffles: rafflesWays, tanjongpagar: tanjongPagarWays, marinabay: marinaBayWays,
}

function checkTraffic(district: District, snapshot: Snapshot) {
  const routes = trafficWays[district.id]
  if (!routes) return
  const rawWays = new Map(snapshot.elements.flatMap((item) => item.type === 'way' ? [[item.id, item]] : []))
  for (const [lane, ways] of Object.entries(routes)) {
    let last: number | undefined
    for (const { id, oneway, reverse } of ways) {
      const raw = rawWays.get(id)
      if (!raw || !raw.tags?.highway || raw.nodes.length < 2) throw new Error(`${lane}: missing traffic way ${id}`)
      const direction = raw.tags.oneway ?? 'no'
      if (direction !== oneway) throw new Error(`${lane}: way ${id} declares ${oneway}, snapshot has ${direction}`)
      const backwards = direction === '-1' || (direction === 'no' && reverse)
      const [start, end] = backwards ? [raw.nodes.at(-1), raw.nodes[0]] : [raw.nodes[0], raw.nodes.at(-1)]
      if (last !== undefined && last !== start) throw new Error(`${lane}: way ${id} does not start at node ${last}`)
      last = end
    }
    console.log(`${lane}: OSM directions and adjacent nodes match`)
  }
}

// --- fetching -------------------------------------------------------------------------------

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const OSM_API = 'https://api.openstreetmap.org/api/0.6'
const UA = { 'User-Agent': 'osm-district-pipeline/1.0' }

// this machine has no IPv6 route; Node's 250 ms happy-eyeballs window is too short for the IPv4 fallback
setDefaultResultOrder('ipv4first')
setDefaultAutoSelectFamilyAttemptTimeout(5000)

/** Overpass, from whichever server answers; a response older than `notBefore` (a stale mirror) counts as a failure. */
async function overpass(q: string, notBefore = ''): Promise<Raw | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length]
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...UA },
        body: new URLSearchParams({ data: q }),
        signal: AbortSignal.timeout(150_000),
      })
      if (res.ok) {
        const raw = (await res.json()) as { osm3s: { timestamp_osm_base: string }; elements: El[] }
        if (raw.osm3s.timestamp_osm_base >= notBefore) return { timestamp: raw.osm3s.timestamp_osm_base, elements: raw.elements }
        console.warn(`${url}: data from ${raw.osm3s.timestamp_osm_base}, older than ${notBefore}`)
      } else console.warn(`${url}: HTTP ${res.status}`)
    } catch (e) {
      console.warn(`${url}: ${(e as Error).message}`)
    }
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)))
  }
  return null
}

async function osmGet(path: string) {
  const res = await fetch(`${OSM_API}${path}`, { headers: UA, signal: AbortSignal.timeout(150_000) })
  if (!res.ok) throw new Error(`${OSM_API}${path}: HTTP ${res.status}`)
  return ((await res.json()) as { elements: El[] }).elements
}

/** Each water relation in full: a bbox (Overpass's global one, or the OSM API's) cuts its outline off at the box. */
async function completeWater(d: District, raw: Raw): Promise<Raw> {
  const elements = [...raw.elements]
  const seen = new Set(elements.map((el) => `${el.type}${el.id}`))
  for (const r of raw.elements.filter((el) => el.type === 'relation' && el.tags?.natural === 'water' && waterKinds(d).includes(el.tags.water)))
    for (const el of await osmGet(`/relation/${r.id}/full.json`)) if (!seen.has(`${el.type}${el.id}`)) seen.add(`${el.type}${el.id}`), elements.push(el)
  return { ...raw, elements }
}

/** The OSM API's bbox call. */
async function osmApi(d: District): Promise<Raw> {
  const [s, w, n, e] = d.bbox
  return { timestamp: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), elements: await osmGet(`/map.json?bbox=${w},${s},${e},${n}`) }
}

/** Strip a response to the kept tags and save it as the district's snapshot. */
function saveSnapshot(d: District, raw: Raw) {
  const streets = new Set(raw.elements.flatMap((e) => (e.type === 'way' && e.tags?.highway && e.tags.name ? [e.tags.name] : [])))
  const elements = raw.elements
    .map((e) => {
      const base =
        e.type === 'node' ? { type: e.type, id: e.id, lat: e.lat, lon: e.lon } : e.type === 'way' ? { type: e.type, id: e.id, nodes: e.nodes } : { type: e.type, id: e.id, members: e.members }
      if (!e.tags) return base as El
      const tags: Tags = {}
      for (const [k, v] of Object.entries(e.tags)) if (KEEP_TAGS.has(k) || (k === 'name' && keepsName(e.tags, streets) && !d.brands?.test(v))) tags[k] = v
      return { ...base, tags } as El
    })
    .sort((a, b) => (a.type === b.type ? a.id - b.id : a.type < b.type ? -1 : 1))
  const snap: Snapshot = { timestamp: raw.timestamp, elements }
  mkdirSync(dirname(snapshotPath(d)), { recursive: true })
  writeFileSync(snapshotPath(d), JSON.stringify(snap) + '\n')
  console.log(`${d.id} snapshot: ${elements.length} elements @ ${snap.timestamp}`)
}

/** Keep the named places from a response, each at one point, with only the tags that say what it is. */
function savePlaces(d: District, raw: Raw) {
  const nodes = new Map<number, [number, number]>()
  const ways = new Map<number, number[]>()
  for (const e of raw.elements) {
    if (e.type === 'node') nodes.set(e.id, [e.lat, e.lon])
    if (e.type === 'way') ways.set(e.id, e.nodes)
  }
  const mean = (ids: number[]): [number, number] | null => {
    const pts = [...new Set(ids)].map((id) => nodes.get(id)).filter((p) => !!p)
    if (!pts.length) return null
    return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
  }
  const r7 = (v: number) => Math.round(v * 1e7) / 1e7
  const [south, west, north, east] = d.bbox
  const elements: PlaceEl[] = []
  for (const e of raw.elements) {
    if (!e.tags || !placeClass(e.tags)) continue
    const at =
      e.type === 'node'
        ? ([e.lat, e.lon] as [number, number])
        : e.type === 'way'
          ? mean(e.nodes)
          : mean(e.members.flatMap((m) => (m.type === 'way' && m.role !== 'inner' ? (ways.get(m.ref) ?? []) : [])))
    if (!at || at[0] < south || at[0] > north || at[1] < west || at[1] > east) continue
    const tags: Tags = {}
    for (const [k, v] of Object.entries(e.tags)) if (PLACE_TAGS.has(k)) tags[k] = v
    elements.push({ type: e.type, id: e.id, lat: r7(at[0]), lon: r7(at[1]), tags })
  }
  elements.sort((a, b) => (a.type === b.type ? a.id - b.id : a.type < b.type ? -1 : 1))
  writeFileSync(placesPath(d), JSON.stringify({ timestamp: raw.timestamp, elements } satisfies PlacesSnapshot) + '\n')
  console.log(`${d.id} places snapshot: ${elements.length} places @ ${raw.timestamp}`)
}

// --- geometry -------------------------------------------------------------------------------

const area2 = (p: Pt[]) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0)
const centroid = (p: Pt[]): Pt => [p.reduce((s, a) => s + a[0], 0) / p.length, p.reduce((s, a) => s + a[1], 0) / p.length]

function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const l2 = dx * dx + dz * dz
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)
}

/** Douglas–Peucker on an open polyline. */
function simplifyLine(p: Pt[], eps: number): Pt[] {
  if (p.length < 3) return p
  let best = 0
  let at = 0
  for (let i = 1; i < p.length - 1; i++) {
    const d = segDist(p[i], p[0], p[p.length - 1])
    if (d > best) (best = d), (at = i)
  }
  if (best <= eps) return [p[0], p[p.length - 1]]
  return [...simplifyLine(p.slice(0, at + 1), eps).slice(0, -1), ...simplifyLine(p.slice(at), eps)]
}

/** Douglas–Peucker on a closed ring, split at its two most distant points so the result is stable. */
function simplifyRing(p: Pt[], eps: number): Pt[] {
  let far = 0
  for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]) > Math.hypot(p[far][0] - p[0][0], p[far][1] - p[0][1])) far = i
  const a = simplifyLine(p.slice(0, far + 1), eps)
  const b = simplifyLine([...p.slice(far), p[0]], eps)
  const out = [...a.slice(0, -1), ...b.slice(0, -1)]
  return out.length >= 3 ? out : p
}

/** The part of a ring inside the square ±r (Sutherland–Hodgman, one side at a time). */
function clipSquare(ring: Pt[], r: number): Pt[] {
  let out = ring
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    const inside = (p: Pt) => sign * p[axis] <= r
    const next: Pt[] = []
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length]
      const b = out[i]
      if (inside(a) !== inside(b)) {
        const t = (sign * r - a[axis]) / (b[axis] - a[axis])
        next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
      if (inside(b)) next.push(b)
    }
    out = next
  }
  return out
}

const r2 = (v: number) => Math.round(v * 100) / 100
const pt = (p: Pt): Pt => [r2(p[0]), r2(p[1])]

function insidePoly(p: Pt, poly: Pt[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** A multipolygon's member ways joined end to end into closed rings of node ids, with the ways each used. Throws on an open ring. */
function joinRings(chains: { way: number; nodes: number[] }[]): { nodes: number[]; ways: number[] }[] {
  const pending = [...chains]
  const rings: { nodes: number[]; ways: number[] }[] = []
  while (pending.length) {
    const first = pending.shift()!
    const ring = { nodes: [...first.nodes], ways: [first.way] }
    while (ring.nodes[0] !== ring.nodes[ring.nodes.length - 1]) {
      const end = ring.nodes[ring.nodes.length - 1]
      const i = pending.findIndex((c) => c.nodes[0] === end || c.nodes[c.nodes.length - 1] === end)
      if (i < 0) throw new Error(`open multipolygon ring ending at node ${end}`)
      const next = pending.splice(i, 1)[0]
      ring.nodes.push(...(next.nodes[0] === end ? next.nodes : [...next.nodes].reverse()).slice(1))
      ring.ways.push(next.way)
    }
    rings.push(ring)
  }
  return rings
}

// --- build ----------------------------------------------------------------------------------

function num(v: string | undefined) {
  if (!v) return null
  const n = parseFloat(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function build(d: District, snap: Snapshot, placesSnap: PlacesSnapshot): [OsmDistrict, OsmPlaces] {
  const KX = 111320 * Math.cos((d.origin.lat * Math.PI) / 180)
  const KZ = 110574
  /** Equirectangular around the origin: metres east, metres south. */
  const project = (lat: number, lon: number): Pt => [(lon - d.origin.lon) * KX, -(lat - d.origin.lat) * KZ]

  const nodes = new Map<number, Pt>()
  const ways = new Map<number, Extract<El, { type: 'way' }>>()
  for (const e of snap.elements) {
    if (e.type === 'node') nodes.set(e.id, project(e.lat, e.lon))
    if (e.type === 'way') ways.set(e.id, e)
  }
  const ring = (ids: number[]) => ids.map((id) => nodes.get(id)).filter((p): p is Pt => !!p)
  const relations = snap.elements.filter((e): e is Extract<El, { type: 'relation' }> => e.type === 'relation')
  /** A relation's rings in one role. */
  const members = (r: Extract<El, { type: 'relation' }>, role: 'outer' | 'inner') =>
    joinRings(r.members.filter((m) => m.type === 'way' && (m.role || 'outer') === role && ways.has(m.ref)).map((m) => ({ way: m.ref, nodes: ways.get(m.ref)!.nodes })))

  // the turn: principal axis of the hero street inside the window, pointing +Z
  let rotation = ((d.bearing ?? 0) * Math.PI) / 180
  if (d.hero) {
    const heroPts: Pt[] = []
    for (const w of ways.values())
      if (w.tags?.name === d.hero.name)
        for (const p of ring(w.nodes)) if (Math.hypot(p[0] - d.window.x, p[1] - d.window.z) < d.hero.r) heroPts.push(p)
    const [mx, mz] = centroid(heroPts)
    let sxx = 0
    let sxz = 0
    let szz = 0
    for (const [x, z] of heroPts) (sxx += (x - mx) ** 2), (sxz += (x - mx) * (z - mz)), (szz += (z - mz) ** 2)
    const axis = 0.5 * Math.atan2(2 * sxz, sxx - szz) // angle of the principal axis from +X
    let dx = Math.cos(axis)
    let dz = Math.sin(axis)
    if (dz < 0) (dx = -dx), (dz = -dz)
    rotation = Math.atan2(-dx, dz) // turning by this sends (dx, dz) to +Z
  }
  const c = Math.cos(rotation)
  const s = Math.sin(rotation)
  const local = (p: Pt): Pt => {
    const x = p[0] - d.window.x
    const z = p[1] - d.window.z
    return [x * c + z * s, -x * s + z * c]
  }
  const near = (p: Pt, r = d.keepR) => Math.hypot(p[0], p[1]) < r
  const closedRing = (ids: number[]) => {
    const p = ring(ids).map(local)
    return p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1] ? p.slice(0, -1) : p
  }

  // --- buildings
  const skip = (t: Tags) => t.building === 'no' || t['building:part'] === 'no' || t.location === 'underground' || t.indoor === 'yes'
  const raw: { id: number; tags: Tags; poly: Pt[]; holes: Pt[][] }[] = []
  for (const w of ways.values()) {
    const t = w.tags
    if (!t || !(t.building || t['building:part']) || w.nodes.length < 4 || skip(t)) continue
    raw.push({ id: w.id, tags: t, poly: closedRing(w.nodes), holes: [] })
  }
  for (const r of relations) {
    if (!r.tags?.building || skip(r.tags)) continue
    const inner = members(r, 'inner').map((m) => closedRing(m.nodes))
    for (const outer of members(r, 'outer')) {
      // an outline of one way keeps that way's id (and its tags); one joined from several takes the relation's
      const way = outer.ways.length === 1 ? ways.get(outer.ways[0])! : null
      if (way?.tags?.building) continue // a building of its own: already in the list
      const poly = closedRing(outer.nodes)
      raw.push({ id: way?.id ?? r.id, tags: { ...r.tags, ...way?.tags }, poly, holes: inner.filter((h) => insidePoly(h[0], poly)) })
    }
  }
  // parts too small to draw (a spire's fins) don't count as the outline being mapped in parts
  const parts = raw.filter((b) => b.tags['building:part'] && Math.abs(area2(b.poly)) / 2 >= 6)
  const buildings: OsmBuilding[] = []
  for (const b of raw) {
    let poly = b.poly
    if (poly.length < 3 || !near(centroid(poly))) continue
    // an outline whose parts are mapped is drawn as its parts, plus a podium up to where the lowest part starts
    let podium: number | null = null
    if (!b.tags['building:part']) {
      const mine = parts.filter((p) => p.id !== b.id && insidePoly(centroid(p.poly), poly))
      if (mine.length) {
        const lowest = Math.min(...mine.map((p) => num(p.tags.min_height) ?? (num(p.tags['building:min_level']) ?? 0) * 3.2))
        if (lowest < 3) continue
        podium = lowest
      }
    }
    poly = simplifyRing(poly, 0.3)
    if (area2(poly) < 0) poly = [...poly].reverse()
    const area = area2(poly) / 2
    if (area < 6) continue
    const holes = b.holes.map((h) => simplifyRing(h, 0.3)).map((h) => (area2(h) > 0 ? [...h].reverse() : h)).filter((h) => h.length >= 3)
    const t = b.tags
    const tagLevels = num(t['building:levels'])
    let height = num(t.height)
    if (height !== null && height <= 0) height = null
    const minHeight = num(t.min_height) ?? (num(t['building:min_level']) ?? 0) * 3.2
    const street = t['addr:street'] ?? null
    const hawker = t.amenity === 'marketplace' || t.amenity === 'food_court'
    const pavilion = t.building === 'pavilion' || t.building === 'roof' || t['building:part'] === 'roof'
    let kind: BuildingKind
    const lv = tagLevels ?? (height ? height / 3.2 : null)
    if (hawker) kind = 'hawker'
    else if (pavilion) kind = 'pavilion'
    else if ((lv ?? 0) >= 9 || (height ?? 0) >= 30) kind = 'tower'
    else if ((lv ?? 3) <= 4 && area < 450 && street !== null) kind = 'shophouse'
    else kind = 'block'
    const levels = Math.max(1, Math.round(tagLevels ?? (height ? height / 3.2 : kind === 'shophouse' ? 2 : area > 1500 ? 6 : area > 300 ? 4 : 2)))
    const FH = kind === 'shophouse' ? 3.7 : kind === 'tower' ? 3.1 : 3.4
    const colour = /^#[0-9a-fA-F]{6}$/.test(t['building:colour'] ?? '') ? t['building:colour'].toLowerCase() : null
    buildings.push({
      id: b.id,
      kind,
      levels,
      height: r2(podium ?? Math.max(height ?? levels * FH, minHeight + 2.5)),
      minHeight: r2(minHeight),
      street,
      no: t['addr:housenumber'] ?? null,
      poly: poly.map(pt),
      ...(holes.length ? { holes: holes.map((h) => h.map(pt)) } : {}),
      ...(colour ? { colour } : {}),
    })
  }
  const byBuildingId = new Map(buildings.map(b => [b.id, b]))
  for (const joint of BUILDING_JOINTS) {
    const lower = byBuildingId.get(joint.lower), upper = byBuildingId.get(joint.upper)
    if (!lower || !upper || lower.height <= upper.minHeight) continue
    const height = joint.at === 'lower roof' ? lower.height : upper.minHeight
    if (height <= lower.minHeight || height >= upper.height) continue
    upper.minHeight = lower.height = height
  }
  buildings.sort((a, b) => a.id - b.id)
  const ids = new Set<number>()
  for (const b of buildings) {
    if (ids.has(b.id)) throw new Error(`two buildings share id ${b.id}`)
    ids.add(b.id)
  }

  // --- roads
  const KINDS: Record<string, RoadKind> = {
    ...(d.water?.includes('reservoir') ? { trunk: 'primary' as const } : {}),
    primary: 'primary', primary_link: 'primary', secondary: 'secondary', secondary_link: 'secondary', tertiary: 'tertiary',
    residential: 'residential', unclassified: 'residential', living_street: 'residential', service: 'service',
    pedestrian: 'pedestrian', footway: 'footway',
  }
  const LANE_W: Record<RoadKind, number> = { primary: 3.4, secondary: 3.4, tertiary: 3.3, residential: 3.2, service: 3.0, pedestrian: 3, footway: 2, cycleway: 1.5 }
  const roads: OsmRoad[] = []
  for (const w of ways.values()) {
    const t = w.tags
    const kind = t?.highway && KINDS[t.highway]
    if (!t || !kind || t.tunnel === 'yes' || t.area === 'yes' || Number(t.layer ?? 0) < 0) continue
    if (kind === 'footway' && t.footway === 'crossing') continue
    const pts = simplifyLine(ring(w.nodes).map(local), 0.4)
    if (pts.length < 2 || !pts.some((p) => near(p, d.roadR))) continue
    const oneway = t.oneway === 'yes'
    const lanes = num(t.lanes) ?? (kind === 'service' || kind === 'pedestrian' || kind === 'footway' ? 1 : oneway ? 1 : 2)
    const alley = kind === 'service' && t.service === 'alley'
    const base = kind === 'service' ? (alley ? 3.6 : 4.5) : kind === 'pedestrian' ? 4 : kind === 'footway' ? 2 : lanes * LANE_W[kind] + (oneway ? 0.8 : 0.4)
    roads.push({ id: w.id, kind, name: t.name ?? null, width: r2(d.widths[w.id] ?? num(t.width) ?? base), lanes, oneway, alley, pts: pts.map(pt) })
  }
  roads.sort((a, b) => a.id - b.id)

  // --- points and areas
  const trees: OsmPoint[] = []
  const busStops: OsmBusStop[] = []
  const entrances: OsmEntrance[] = []
  const crossings: OsmCrossing[] = []
  const lamps: OsmPoint[] = []
  const signals: OsmPoint[] = []
  for (const e of snap.elements) {
    if (e.type !== 'node' || !e.tags) continue
    const [x, z] = pt(local(project(e.lat, e.lon)))
    if (!near([x, z])) continue
    if (e.tags.natural === 'tree') trees.push({ id: e.id, x, z })
    if (e.tags.highway === 'street_lamp') lamps.push({ id: e.id, x, z })
    if (e.tags.highway === 'traffic_signals') signals.push({ id: e.id, x, z })
    if (e.tags.highway === 'crossing') {
      const zebra = e.tags.crossing_ref === 'zebra' || e.tags.crossing === 'zebra' || e.tags.crossing === 'uncontrolled' || e.tags.crossing === 'marked'
      crossings.push({ id: e.id, x, z, kind: e.tags.crossing === 'traffic_signals' ? 'signals' : zebra ? 'zebra' : 'plain' })
    }
    if (e.tags.highway === 'bus_stop') busStops.push({ id: e.id, x, z, ref: e.tags.asset_ref ?? e.tags.ref ?? null, name: e.tags.name ?? null })
    if (e.tags.railway === 'subway_entrance') {
      const station = e.tags.name?.replace(/\s*\(.*\)\s*$/, '') ?? null
      entrances.push({ id: e.id, x, z, ref: e.tags.ref ?? null, station })
    }
  }
  const areas: OsmArea[] = []
  for (const w of ways.values()) {
    const t = w.tags
    if (!t || !(t.leisure === 'park' || t.landuse === 'grass')) continue
    let poly = simplifyRing(ring(w.nodes).map(local).slice(0, -1), 0.4)
    if (poly.length < 3 || !near(centroid(poly))) continue
    if (area2(poly) < 0) poly = [...poly].reverse()
    areas.push({ id: w.id, kind: t.leisure === 'park' ? 'park' : 'grass', poly: poly.map(pt) })
  }
  // the river (and the bay): each multipolygon joined into one outline, cut to the square the district can see
  for (const r of relations) {
    if (r.tags?.natural !== 'water' || !waterKinds(d).includes(r.tags.water)) continue
    for (const outer of members(r, 'outer')) {
      let poly = simplifyRing(clipSquare(closedRing(outer.nodes), d.keepR), 0.4)
      if (poly.length < 3) continue
      if (area2(poly) < 0) poly = [...poly].reverse()
      areas.push({ id: r.id, kind: 'water', poly: poly.map(pt) })
    }
  }
  for (const list of [trees, busStops, entrances, crossings, lamps, signals, areas] as { id: number }[][]) list.sort((a, b) => a.id - b.id)

  // --- named places, for the map
  const places: OsmPlace[] = []
  for (const e of placesSnap.elements) {
    const cls = placeClass(e.tags)
    const [x, z] = pt(local(project(e.lat, e.lon)))
    if (!cls || !near([x, z])) continue
    // an MRT exit's name is often only its station's ("Tanjong Pagar (EWL)"): add the exit letter
    const exit = cls === 'railway=subway_entrance' && e.tags.ref && !/\bexit\b/i.test(e.tags.name) ? ` Exit ${e.tags.ref}` : ''
    places.push({ id: `${e.type[0]}${e.id}`, name: e.tags.name.trim() + exit, cls, ...(e.tags.wikidata ? { notable: true as const } : {}), x, z })
  }

  const attribution = '© OpenStreetMap contributors, ODbL'
  return [{
    attribution,
    snapshot: snap.timestamp,
    origin: { lat: d.origin.lat, lon: d.origin.lon },
    rotation: Math.round(rotation * 1e5) / 1e5,
    buildings,
    roads,
    trees,
    busStops,
    entrances,
    crossings,
    lamps,
    signals,
    areas,
  }, { attribution, snapshot: placesSnap.timestamp, places }]
}

/** Frontage gaps along each named carriageway in the window, for setting `widths` by hand. */
function frontage(o: OsmDistrict) {
  const edges = o.buildings.flatMap((b) => b.poly.map((p, i) => [p, b.poly[(i + 1) % b.poly.length]] as const))
  const cast = (from: Pt, dir: Pt) => {
    let best = 40
    for (const [a, b] of edges) {
      const ex = b[0] - a[0]
      const ez = b[1] - a[1]
      const den = dir[0] * ez - dir[1] * ex
      if (Math.abs(den) < 1e-9) continue
      const t = ((a[0] - from[0]) * ez - (a[1] - from[1]) * ex) / den
      const u = ((a[0] - from[0]) * dir[1] - (a[1] - from[1]) * dir[0]) / den
      if (t > 0 && t < best && u >= 0 && u <= 1) best = t
    }
    return best
  }
  for (const r of o.roads) {
    if (!r.name || r.kind === 'footway') continue
    const gaps: [number, number][] = []
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [a, b] = [r.pts[i], r.pts[i + 1]]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (let t = 2; t < len - 2; t += 3) {
        const from: Pt = [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len]
        if (Math.hypot(from[0], from[1]) > 70) continue
        const n: Pt = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
        gaps.push([cast(from, n), cast(from, [-n[0], -n[1]])])
      }
    }
    if (!gaps.length) continue
    const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]
    console.log(`  ${r.id} ${r.name} (${r.kind}, ${r.lanes} lane${r.oneway ? ', one-way' : ''}) width ${r.width}: frontage left ${med(gaps.map((g) => g[0])).toFixed(1)} right ${med(gaps.map((g) => g[1])).toFixed(1)}`)
  }
}

function emit(d: District, o: OsmDistrict): string {
  const j = (v: unknown) => JSON.stringify(v)
  const turn = d.hero ? `turned ${((o.rotation * 180) / Math.PI).toFixed(2)}° so ${d.hero.name} runs along +Z` : 'not turned (north is -Z)'
  const lines = [
    '// GENERATED by scripts/osm/build.ts — do not edit; rerun the script.',
    `// Map data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). Snapshot ${o.snapshot}.`,
    `// Projection: equirectangular around ${o.origin.lat}, ${o.origin.lon}; origin moved to the walkable window and ${turn}.`,
    '',
    "import type { OsmDistrict } from '../osm'",
    '',
    `export const ${d.constName}: OsmDistrict = {`,
    `  attribution: ${j(o.attribution)},`,
    `  snapshot: ${j(o.snapshot)},`,
    `  origin: ${j(o.origin)},`,
    `  rotation: ${o.rotation},`,
    '  buildings: [',
    ...o.buildings.map((b) => `    ${j(b)},`),
    '  ],',
    '  roads: [',
    ...o.roads.map((r) => `    ${j(r)},`),
    '  ],',
    `  trees: ${j(o.trees)},`,
    `  busStops: ${j(o.busStops)},`,
    `  entrances: ${j(o.entrances)},`,
    `  crossings: ${j(o.crossings)},`,
    `  lamps: ${j(o.lamps)},`,
    `  signals: ${j(o.signals)},`,
    '  areas: [',
    ...o.areas.map((a) => `    ${j(a)},`),
    '  ],',
    '}',
    '',
  ]
  return lines.join('\n')
}

function emitPlaces(d: District, p: OsmPlaces): string {
  const j = (v: unknown) => JSON.stringify(v)
  return [
    '// GENERATED by scripts/osm/build.ts — do not edit; rerun the script.',
    `// Map data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). Places snapshot ${p.snapshot}.`,
    `// Named places for the city map, in the frame of ${d.constName} (osm.generated.ts). No sign in the 3D world paints these names.`,
    '',
    "import type { OsmPlaces } from '../osm'",
    '',
    `export const ${d.constName.replace(/_OSM$/, '_PLACES')}: OsmPlaces = {`,
    `  attribution: ${j(p.attribution)},`,
    `  snapshot: ${j(p.snapshot)},`,
    '  places: [',
    ...p.places.map((x) => `    ${j(x)},`),
    '  ],',
    '}',
    '',
  ].join('\n')
}

const args = process.argv.slice(2)
const flag = (name: string) => {
  const i = args.indexOf(name)
  return i < 0 ? null : (args[i + 1] ?? '')
}
const named = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--raw'))
const unknown = named.filter((id) => !DISTRICTS.some((d) => d.id === id))
if (unknown.length) throw new Error(`unknown district ${unknown.join(', ')}; have ${DISTRICTS.map((d) => d.id).join(', ')}`)
const chosen = named.length ? DISTRICTS.filter((d) => named.includes(d.id)) : DISTRICTS
if ((args.includes('--refresh') || flag('--raw') !== null) && chosen.length !== 1) throw new Error('--refresh and --raw take one district')

for (const d of chosen) {
  const rawFile = flag('--raw')
  if (rawFile) {
    // an Overpass response, or a snapshot to strip again
    const raw = JSON.parse(readFileSync(rawFile, 'utf8')) as { osm3s?: { timestamp_osm_base: string }; timestamp?: string; elements: El[] }
    saveSnapshot(d, { timestamp: raw.osm3s?.timestamp_osm_base ?? raw.timestamp!, elements: raw.elements })
  } else if (args.includes('--refresh')) saveSnapshot(d, await completeWater(d, (await overpass(query(d))) ?? (await osmApi(d))))
  const snap = JSON.parse(readFileSync(snapshotPath(d), 'utf8')) as Snapshot
  // no older than the 3D world's snapshot, so the map never shows places that have since closed
  if (args.includes('--places')) savePlaces(d, (await overpass(placesQuery(d), snap.timestamp)) ?? (await osmApi(d)))
  const [o, places] = build(d, snap, JSON.parse(readFileSync(placesPath(d), 'utf8')) as PlacesSnapshot)
  const out: [string, string][] = [
    [outPath(d), emit(d, o)],
    [placesOutPath(d), emitPlaces(d, places)],
  ]
  if (args.includes('--check')) {
    for (const [path, text] of out) {
      const same = existsSync(path) && readFileSync(path, 'utf8') === text
      console.log(`${path}: ${same ? 'matches its snapshots' : 'STALE, rerun the script'}`)
      if (!same) process.exitCode = 1
    }
    checkTraffic(d, snap)
    continue
  }
  mkdirSync(dirname(outPath(d)), { recursive: true })
  for (const [path, text] of out) writeFileSync(path, text)
  const kinds = o.buildings.reduce<Record<string, number>>((a, b) => ((a[b.kind] = (a[b.kind] ?? 0) + 1), a), {})
  console.log(`wrote ${outPath(d)}`)
  console.log(
    `  turned ${((o.rotation * 180) / Math.PI).toFixed(2)}°; buildings ${JSON.stringify(kinds)}; roads ${o.roads.length}; trees ${o.trees.length}; stops ${o.busStops.length}; entrances ${o.entrances.length}; crossings ${o.crossings.length}; lamps ${o.lamps.length}; signals ${o.signals.length}; areas ${o.areas.length}; places ${places.places.length}`,
  )
  frontage(o)
}
