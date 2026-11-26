import { WALK_RECT } from '@shared/net/config'
import type { Surface } from '../../districts/active'
import { portalColliders, type AABB } from '../../layout'
import type { OsmDistrict, OsmRoad, Pt } from '../osm'

// © OpenStreetMap contributors, ODbL. Area C survey from 26 November 2026.
// East/south metres around 1.3018, 103.9153, turned 20° to follow the coast.
const promenade: Pt[] = [
  [-435.6, 85.1], [-382.5, 72.5], [-367.5, 71.2], [-331.4, 78.8], [-301.6, 74.3],
  [-275.7, 67.3], [-247.5, 63.7], [-219.2, 66.9], [-202.7, 64.7], [-158.4, 52.3],
  [-113.3, 55.9], [-103.3, 61], [-87.3, 75.7], [-67.1, 80.5], [-49.9, 78.8],
  [-0.1, 72.3], [37.1, 66.9], [81, 53.9], [113.4, 52.9], [136.4, 49.5],
  [194.2, 55.2], [294.6, 67.7], [335.9, 72.9], [387, 68.3], [411, 73.2], [456, 82.1],
]
const cycleway: Pt[] = [
  [-426.2, 49.4], [-364.7, 47.8], [-342.5, 47], [-319.5, 37.3], [-276.9, 38.7],
  [-248.8, 41.5], [-202.8, 34.4], [-150.6, 41.9], [-102.7, 51], [-82.1, 55.5],
  [-65.8, 65.2], [-47.4, 69.9], [-28.4, 69.3], [-1.6, 61.7], [32.5, 47.4],
  [83.8, 42.6], [180.2, 43.5], [254.6, 55.1], [293.1, 58.7], [339.8, 63.6],
  [360.5, 62.9], [374, 59.8], [386.6, 62.5], [410.1, 66.5],
]

function line(id: number, kind: OsmRoad['kind'], width: number, pts: Pt[], name: string | null = null): OsmRoad {
  return { id, kind, width, pts, name, lanes: 1, oneway: false, alley: false }
}

export const paths = [
  line(455246818, 'footway', 4, promenade),
  line(174718074, 'cycleway', 3.5, cycleway),
  line(427934680, 'footway', 2.4, [[-427.7, -0.3], [-398.7, 7.9], [-364.9, 12.8], [-259.4, 15],
    [-148, 21.6], [-85.3, 26.6], [-36.8, 31.9], [9.2, 29.4], [27.9, 28.3]]),
  line(181453969, 'footway', 2.4, [[27.9, 28.3], [41.6, 14.5], [63.2, 4.5], [81.7, 3.3],
    [153.2, 9.3], [175.4, 17.5], [205.4, 13.3], [222.2, 2.9], [227, -4.9], [225.8, -28.3], [214.6, -51.3]]),
  line(897364616, 'footway', 3.5, [[407.4, -20.6], [398.2, -1.6], [405.8, 39], [410.1, 66.5], [411, 73.2]], 'Siglap Park Connector'),
]

// Sandy reaches of coastline way 692845675. The narrow groynes are omitted.
export const shore: Pt[] = [
  [-455, 124], [-411.9, 127.9], [-351.9, 129.8], [-326.5, 109], [-293.6, 101.9],
  [-205.1, 97], [-128.7, 100], [-104.4, 104.7], [-87.1, 120.6], [-41.6, 115.7], [-28.8, 102.7],
  [-3.2, 96.9], [62.4, 92.7], [115.8, 91.4], [186.1, 95.2], [220.3, 117.3],
  [263.1, 109.5], [301.9, 119], [389, 144.6], [441.9, 164.1],
]

export function crossSection(path: readonly Pt[], x: number) {
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1]
    const [bx, bz] = path[i]
    if (x <= bx) return az + (bz - az) * Math.max(0, (x - ax) / (bx - ax))
  }
  return path[path.length - 1][1]
}

export const landEdge: Pt[] = promenade.map(([x, z]) => [x, z + 5.5])

function onPath(path: OsmRoad, x: number, z: number) {
  const half = path.width / 2
  for (let i = 1; i < path.pts.length; i++) {
    const [ax, az] = path.pts[i - 1], [bx, bz] = path.pts[i]
    if (x < Math.min(ax, bx) - half || x > Math.max(ax, bx) + half ||
        z < Math.min(az, bz) - half || z > Math.max(az, bz) + half) continue
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 <= half * half) return true
  }
  return false
}

export function surface(x: number, z: number): Surface {
  const path = paths.find(candidate => onPath(candidate, x, z))
  if (path?.kind === 'cycleway') return 'asphalt'
  return path || z >= crossSection(landEdge, x) ? 'pavers' : 'grass'
}

export const walk = WALK_RECT.eastcoastpark
export const spawn = { x: -330, z: 76, face: Math.PI / 2 }
export const portal = { x: -345, z: 59, face: Math.PI / 2 }
export const arrival = { x: -338, z: 63, face: Math.PI / 2 }

export const destinations = [
  { key: 'ecp-marine-cove', name: 'Marine Cove', x: -317, z: 74 },
  { key: 'ecp-raintree-cove', name: 'Raintree Cove', x: 108, z: 8 },
  { key: 'ecp-siglap', name: 'Siglap Park Connector', x: 411, z: 72 },
]

export const isWater = (x: number, z: number) => z > crossSection(shore, x) - 1

export const CHUNK_SIZE = 128
export const CHUNK_COUNT = Math.ceil((walk.maxX - walk.minX) / CHUNK_SIZE)
export const chunkAt = (x: number) => Math.min(CHUNK_COUNT - 1, Math.max(0, Math.floor((x - walk.minX) / CHUNK_SIZE)))

export const trees = Array.from({ length: 96 }, (_, i) => {
  const row = i % 4
  const x = walk.minX + 10 + Math.floor(i / 4) * 32 + 8 * Math.sin(i * 2.9)
  const palm = row === 1
  const z = palm ? crossSection(landEdge, x) - 1.3 : crossSection(cycleway, x) - 11 - row * 16 - 6 * Math.sin(i * 2)
  return { x, z, palm }
})

export const benches = [-314, -213, -91, 33, 153, 272, 380].map(x => ({ x, z: crossSection(landEdge, x) - 2.2 }))

export function colliders(): AABB[] {
  const out = portalColliders(portal.x, portal.z, portal.face)
  for (let x = walk.minX; x < walk.maxX; x += 2) {
    const end = Math.min(x + 2, walk.maxX)
    const edge = Math.min(crossSection(shore, x), crossSection(shore, end)) - 1
    if (edge < walk.maxZ) out.push({ min: [x, -1, edge], max: [end, 2, walk.maxZ + 1], movementOnly: true })
  }
  for (const { x, z, palm } of trees) {
    const r = palm ? 0.22 : 0.48
    out.push({ min: [x - r, 0, z - r], max: [x + r, 3.3, z + r] })
  }
  for (const { x, z } of benches) out.push({ min: [x - 0.98, 0.06, z - 0.3], max: [x + 0.98, 0.91, z + 0.3] })
  for (const { x, z } of destinations) out.push({ min: [x + 3.35, 0.06, z - 2.75], max: [x + 3.45, 2.71, z - 2.65] })
  return out
}

export const coastMap: OsmDistrict = {
  attribution: '© OpenStreetMap contributors, ODbL', snapshot: '2026-11-26',
  origin: { lat: 1.3018, lon: 103.9153 }, rotation: -Math.PI / 9,
  buildings: [], roads: paths, trees: [], busStops: [], entrances: [], crossings: [], lamps: [], signals: [],
  areas: [
    { id: 19580129, kind: 'park', poly: [[-455, -100], [441.9, -100], ...shore.slice().reverse()] },
    { id: 692845675, kind: 'water', poly: [...shore, [441.9, 330], [-455, 330]] },
  ],
}
