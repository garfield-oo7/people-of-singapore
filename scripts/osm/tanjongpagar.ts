// Tanjong Pagar from OpenStreetMap → src/game/sg/tanjongpagar/osm.generated.ts
//
//   node scripts/osm/tanjongpagar.ts            rebuild from the committed snapshot
//   node scripts/osm/tanjongpagar.ts --refresh  fetch a fresh snapshot from Overpass first
//
// The game never fetches: it imports the generated module. The snapshot keeps only the tags
// the game uses (no business names), so a rebuild is reproducible offline.
// Data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).

import { setDefaultResultOrder } from 'node:dns'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { BuildingKind, OsmArea, OsmBuilding, OsmBusStop, OsmCrossing, OsmDistrict, OsmEntrance, OsmPoint, OsmRoad, Pt, RoadKind } from '../../src/game/sg/osm'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SNAPSHOT = join(ROOT, 'scripts/osm/data/tanjongpagar.snapshot.json')
const OUT = join(ROOT, 'src/game/sg/tanjongpagar/osm.generated.ts')

// --- what to take ---------------------------------------------------------------------------

/** south, west, north, east. The conservation area plus a ring for the skyline (the Pinnacle, Guoco). */
const BBOX = [1.2752, 103.8392, 1.2818, 103.8486] as const
/** Projection origin: the centre of the Tanjong Pagar conservation area. */
const ORIGIN = { lat: 1.27875, lon: 103.84375 }
/** The walkable window's centre in projected metres (east, south): Tanjong Pagar Road between bus stops 05421 and 05429. */
const WINDOW = { x: -17, z: 138 }
/** The hero street: the map turns so its run through the window points along +Z. */
const HERO = 'Tanjong Pagar Road'
const HERO_R = 32
/** Keep everything within this radius of the window (m); further out is haze. */
const KEEP_R = 420

/**
 * Kerb-to-kerb widths measured from the frontage gaps the script prints (see `frontage`),
 * where the lane count alone gives a street that is too narrow or too wide. Keyed by OSM way id.
 */
const WIDTH: Record<number, number> = {}

const QUERY = `[out:json][timeout:90][bbox:${BBOX.join(',')}];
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
);
out body;
>;
out skel qt;`

// tags the game uses; everything else (shop names, phones, websites) is dropped before saving
const KEEP_TAGS = new Set([
  'building', 'building:part', 'building:levels', 'building:min_level', 'height', 'min_height', 'addr:street', 'addr:housenumber',
  'amenity', 'highway', 'lanes', 'width', 'oneway', 'service', 'footway', 'tunnel', 'layer', 'area',
  'natural', 'railway', 'ref', 'asset_ref', 'leisure', 'landuse', 'type', 'crossing', 'crossing_ref',
])
// names are kept only for streets, stops and stations
const NAMED = (t: Tags) => !!(t.highway || t.railway)

type Tags = Record<string, string>
type El =
  | { type: 'node'; id: number; lat: number; lon: number; tags?: Tags }
  | { type: 'way'; id: number; nodes: number[]; tags?: Tags }
  | { type: 'relation'; id: number; members: { type: string; ref: number; role: string }[]; tags?: Tags }
type Snapshot = { timestamp: string; elements: El[] }

const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']

// this machine has no IPv6 route; Node's 250 ms happy-eyeballs window is too short for the IPv4 fallback
setDefaultResultOrder('ipv4first')
setDefaultAutoSelectFamilyAttemptTimeout(5000)

async function overpass(): Promise<{ osm3s: { timestamp_osm_base: string }; elements: El[] }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = MIRRORS[attempt % MIRRORS.length]
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'osm-district-pipeline/1.0' },
        body: new URLSearchParams({ data: QUERY }),
        signal: AbortSignal.timeout(120_000),
      })
      if (res.ok) return await res.json()
      console.warn(`${url}: HTTP ${res.status}`)
    } catch (e) {
      console.warn(`${url}: ${(e as Error).message}`)
    }
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)))
  }
  throw new Error('Overpass: every mirror failed')
}

async function refresh() {
  const raw = await overpass()
  const elements = raw.elements
    .map((e) => {
      if (!e.tags) return e
      const tags: Tags = {}
      for (const [k, v] of Object.entries(e.tags)) if (KEEP_TAGS.has(k) || (k === 'name' && NAMED(e.tags))) tags[k] = v
      return { ...e, tags }
    })
    .sort((a, b) => (a.type === b.type ? a.id - b.id : a.type < b.type ? -1 : 1))
  const snap: Snapshot = { timestamp: raw.osm3s.timestamp_osm_base, elements }
  mkdirSync(dirname(SNAPSHOT), { recursive: true })
  writeFileSync(SNAPSHOT, JSON.stringify(snap) + '\n')
  console.log(`snapshot: ${elements.length} elements @ ${snap.timestamp}`)
}

// --- geometry -------------------------------------------------------------------------------

const KX = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180)
const KZ = 110574
/** Equirectangular around ORIGIN: metres east, metres south. */
const project = (lat: number, lon: number): Pt => [(lon - ORIGIN.lon) * KX, -(lat - ORIGIN.lat) * KZ]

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

// --- build ----------------------------------------------------------------------------------

function num(v: string | undefined) {
  if (!v) return null
  const n = parseFloat(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function build(snap: Snapshot): OsmDistrict {
  const nodes = new Map<number, Pt>()
  const ways = new Map<number, Extract<El, { type: 'way' }>>()
  for (const e of snap.elements) {
    if (e.type === 'node') nodes.set(e.id, project(e.lat, e.lon))
    if (e.type === 'way') ways.set(e.id, e)
  }
  const ring = (ids: number[]) => ids.map((id) => nodes.get(id)).filter((p): p is Pt => !!p)

  // the turn: principal axis of the hero street inside the window, pointing +Z
  const heroPts: Pt[] = []
  for (const w of ways.values())
    if (w.tags?.name === HERO)
      for (const p of ring(w.nodes)) if (Math.hypot(p[0] - WINDOW.x, p[1] - WINDOW.z) < HERO_R) heroPts.push(p)
  const [mx, mz] = centroid(heroPts)
  let sxx = 0
  let sxz = 0
  let szz = 0
  for (const [x, z] of heroPts) (sxx += (x - mx) ** 2), (sxz += (x - mx) * (z - mz)), (szz += (z - mz) ** 2)
  const axis = 0.5 * Math.atan2(2 * sxz, sxx - szz) // angle of the principal axis from +X
  let dx = Math.cos(axis)
  let dz = Math.sin(axis)
  if (dz < 0) (dx = -dx), (dz = -dz)
  const rotation = Math.atan2(-dx, dz) // turning by this sends (dx, dz) to +Z
  const c = Math.cos(rotation)
  const s = Math.sin(rotation)
  const local = (p: Pt): Pt => {
    const x = p[0] - WINDOW.x
    const z = p[1] - WINDOW.z
    return [x * c + z * s, -x * s + z * c]
  }
  const near = (p: Pt, r = KEEP_R) => Math.hypot(p[0], p[1]) < r

  // --- buildings
  const raw: { id: number; tags: Tags; poly: Pt[] }[] = []
  for (const w of ways.values()) {
    const t = w.tags
    if (!t || !(t.building || t['building:part']) || w.nodes.length < 4) continue
    if (t.building === 'no' || t['building:part'] === 'no') continue
    raw.push({ id: w.id, tags: t, poly: ring(w.nodes).map(local) })
  }
  for (const e of snap.elements) {
    if (e.type !== 'relation' || !e.tags?.building) continue
    for (const m of e.members) {
      const w = m.role === 'outer' && ways.get(m.ref)
      if (w && !w.tags?.building) raw.push({ id: w.id, tags: { ...e.tags, ...w.tags }, poly: ring(w.nodes).map(local) })
    }
  }
  const parts = raw.filter((b) => b.tags['building:part'])
  const buildings: OsmBuilding[] = []
  for (const b of raw) {
    let poly = b.poly
    if (poly.length > 1 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) poly = poly.slice(0, -1)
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
    buildings.push({
      id: b.id,
      kind,
      levels,
      height: r2(podium ?? Math.max(height ?? levels * FH, minHeight + 2.5)),
      minHeight: r2(minHeight),
      street,
      no: t['addr:housenumber'] ?? null,
      poly: poly.map(pt),
    })
  }
  buildings.sort((a, b) => a.id - b.id)

  // --- roads
  const KINDS: Record<string, RoadKind> = {
    primary: 'primary', primary_link: 'primary', secondary: 'secondary', secondary_link: 'secondary', tertiary: 'tertiary',
    residential: 'residential', unclassified: 'residential', living_street: 'residential', service: 'service',
    pedestrian: 'pedestrian', footway: 'footway',
  }
  const LANE_W: Record<RoadKind, number> = { primary: 3.4, secondary: 3.4, tertiary: 3.3, residential: 3.2, service: 3.0, pedestrian: 3, footway: 2 }
  const roads: OsmRoad[] = []
  for (const w of ways.values()) {
    const t = w.tags
    const kind = t?.highway && KINDS[t.highway]
    if (!t || !kind || t.tunnel === 'yes' || t.area === 'yes' || Number(t.layer ?? 0) < 0) continue
    if (kind === 'footway' && t.footway === 'crossing') continue
    const pts = simplifyLine(ring(w.nodes).map(local), 0.4)
    if (pts.length < 2 || !pts.some((p) => near(p, 320))) continue
    const oneway = t.oneway === 'yes'
    const lanes = num(t.lanes) ?? (kind === 'service' || kind === 'pedestrian' || kind === 'footway' ? 1 : oneway ? 1 : 2)
    const alley = kind === 'service' && t.service === 'alley'
    const base = kind === 'service' ? (alley ? 3.6 : 4.5) : kind === 'pedestrian' ? 4 : kind === 'footway' ? 2 : lanes * LANE_W[kind] + (oneway ? 0.8 : 0.4)
    roads.push({ id: w.id, kind, name: t.name ?? null, width: r2(WIDTH[w.id] ?? num(t.width) ?? base), lanes, oneway, alley, pts: pts.map(pt) })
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
  for (const list of [trees, busStops, entrances, crossings, lamps, signals, areas] as { id: number }[][]) list.sort((a, b) => a.id - b.id)

  return {
    attribution: '© OpenStreetMap contributors, ODbL',
    snapshot: snap.timestamp,
    origin: { lat: ORIGIN.lat, lon: ORIGIN.lon },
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
  }
}

/** Frontage gaps along each named carriageway in the window, for setting WIDTH by hand. */
function frontage(d: OsmDistrict) {
  const edges = d.buildings.flatMap((b) => b.poly.map((p, i) => [p, b.poly[(i + 1) % b.poly.length]] as const))
  const cast = (o: Pt, dir: Pt) => {
    let best = 40
    for (const [a, b] of edges) {
      const ex = b[0] - a[0]
      const ez = b[1] - a[1]
      const den = dir[0] * ez - dir[1] * ex
      if (Math.abs(den) < 1e-9) continue
      const t = ((a[0] - o[0]) * ez - (a[1] - o[1]) * ex) / den
      const u = ((a[0] - o[0]) * dir[1] - (a[1] - o[1]) * dir[0]) / den
      if (t > 0 && t < best && u >= 0 && u <= 1) best = t
    }
    return best
  }
  for (const r of d.roads) {
    if (!r.name || r.kind === 'footway') continue
    const gaps: [number, number][] = []
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [a, b] = [r.pts[i], r.pts[i + 1]]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (let t = 2; t < len - 2; t += 3) {
        const o: Pt = [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len]
        if (Math.hypot(o[0], o[1]) > 70) continue
        const n: Pt = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
        gaps.push([cast(o, n), cast(o, [-n[0], -n[1]])])
      }
    }
    if (!gaps.length) continue
    const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]
    console.log(`  ${r.id} ${r.name} (${r.kind}, ${r.lanes} lane${r.oneway ? ', one-way' : ''}) width ${r.width}: frontage left ${med(gaps.map((g) => g[0])).toFixed(1)} right ${med(gaps.map((g) => g[1])).toFixed(1)}`)
  }
}

function emit(d: OsmDistrict) {
  const j = (v: unknown) => JSON.stringify(v)
  const lines = [
    '// GENERATED by scripts/osm/tanjongpagar.ts — do not edit; rerun the script.',
    `// Map data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). Snapshot ${d.snapshot}.`,
    `// Projection: equirectangular around ${d.origin.lat}, ${d.origin.lon}; origin moved to the walkable window and turned ${((d.rotation * 180) / Math.PI).toFixed(2)}° so ${HERO} runs along +Z.`,
    '',
    "import type { OsmDistrict } from '../osm'",
    '',
    'export const TP_OSM: OsmDistrict = {',
    `  attribution: ${j(d.attribution)},`,
    `  snapshot: ${j(d.snapshot)},`,
    `  origin: ${j(d.origin)},`,
    `  rotation: ${d.rotation},`,
    '  buildings: [',
    ...d.buildings.map((b) => `    ${j(b)},`),
    '  ],',
    '  roads: [',
    ...d.roads.map((r) => `    ${j(r)},`),
    '  ],',
    `  trees: ${j(d.trees)},`,
    `  busStops: ${j(d.busStops)},`,
    `  entrances: ${j(d.entrances)},`,
    `  crossings: ${j(d.crossings)},`,
    `  lamps: ${j(d.lamps)},`,
    `  signals: ${j(d.signals)},`,
    '  areas: [',
    ...d.areas.map((a) => `    ${j(a)},`),
    '  ],',
    '}',
    '',
  ]
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, lines.join('\n'))
}

if (process.argv.includes('--refresh')) await refresh()
const district = build(JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as Snapshot)
emit(district)
const kinds = district.buildings.reduce<Record<string, number>>((a, b) => ((a[b.kind] = (a[b.kind] ?? 0) + 1), a), {})
console.log(`wrote ${OUT}`)
console.log(`  turned ${((district.rotation * 180) / Math.PI).toFixed(2)}°; buildings ${JSON.stringify(kinds)}; roads ${district.roads.length}; trees ${district.trees.length}; stops ${district.busStops.length}; entrances ${district.entrances.length}; crossings ${district.crossings.length}; lamps ${district.lamps.length}; signals ${district.signals.length}; areas ${district.areas.length}`)
frontage(district)
