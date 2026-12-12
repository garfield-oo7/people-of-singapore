import { ECP } from './palette'
import { WALK_RECT } from '@shared/net/config'
import type { Surface } from '../../districts/active'
import { portalColliders, type AABB } from '../../layout'
import type { OsmBuilding, OsmDistrict, OsmRoad, Pt } from '../osm'
import { onPlayground, playColliders, tower } from './playgroundLayout'
import { hut, hutRoof, onShelterFloor, onSwingPad, pavilion, pavilionRoof, shelterColliders } from './raintree'
import { siglapFingerpost, siglapLamp } from './siglap'

// © OpenStreetMap contributors, ODbL. Area C survey from 26 November 2026.
// East/south metres around 1.3018, 103.9153, turned 20° to follow the coast.
const promenade: Pt[] = [
  [-435.6, 85.1], [-382.5, 72.5], [-367.5, 71.2], [-331.4, 78.8], [-301.6, 74.3],
  [-275.7, 67.3], [-247.5, 63.7], [-219.2, 66.9], [-202.7, 64.7], [-158.4, 52.3],
  [-113.3, 55.9], [-103.3, 61], [-87.3, 75.7], [-67.1, 80.5], [-49.9, 78.8],
  [-0.1, 72.3], [37.1, 66.9], [81, 53.9], [113.4, 52.9], [136.4, 49.5],
  [194.2, 55.2], [294.6, 67.7], [335.9, 72.9], [387, 68.3], [411, 73.2], [424.8, 77.1], [456, 82.1],
]
// Way 229864740 continues the same asphalt east of the Siglap crossing.
const cycleway: Pt[] = [
  [-426.2, 49.4], [-364.7, 47.8], [-342.5, 47], [-319.5, 37.3], [-276.9, 38.7],
  [-248.8, 41.5], [-202.8, 34.4], [-150.6, 41.9], [-102.7, 51], [-82.1, 55.5],
  [-65.8, 65.2], [-47.4, 69.9], [-28.4, 69.3], [-1.6, 61.7], [32.5, 47.4],
  [83.8, 42.6], [180.2, 43.5], [254.6, 55.1], [293.1, 58.7], [339.8, 63.6],
  [360.5, 62.9], [374, 59.8], [386.6, 62.5], [410.1, 66.5], [433.3, 73.9],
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
  line(897364616, 'footway', 3.5, [[407.4, -20.6], [398.2, -1.6], [405.8, 39], [410.1, 66.5]], 'Siglap Park Connector'),
  line(229864739, 'footway', 3.5, [[410.1, 66.5], [411, 73.2]], 'Siglap Park Connector'),
]

// Coastline way 692845675 v11. Each head starts and ends at the sand.
const westernHead: Pt[] = [
  [-393, 142.7], [-398.3, 143.6], [-400.8, 147.9], [-399.9, 152.6],
  [-396.2, 155.7], [-342, 146.9], [-339.5, 142.6], [-340.4, 137.9],
  [-344, 134.8], [-353.1, 136.3],
]
const marineHead: Pt[] = [
  [-87.1, 120.6], [-89.8, 120.9], [-92.5, 125.1], [-91.9, 129.9],
  [-88.4, 133.1], [-33.8, 127.3], [-31.1, 123.1], [-31.7, 118.3],
  [-35.1, 115.0], [-41.6, 115.7],
]
const raintreeHead: Pt[] = [
  [220.3, 117.3], [210.9, 118.3], [208.8, 120.7], [209.1, 123.2],
  [211.8, 124.9], [253.7, 120.3], [255.7, 117.8], [255.3, 115.4],
  [252.5, 113.8],
]
export const groynes = [westernHead, marineHead, raintreeHead]

const westOfHead: Pt[] = [[-455, 124], [-411.9, 127.9], [-396.8, 133.6]]
const westernBeach: Pt[] = [
  [-351.9, 129.8],
  [-349.3, 124.3], [-345.2, 119.4], [-339.7, 115.2], [-333.2, 111.5],
  [-326.5, 109.0], [-293.6, 101.9], [-205.1, 97.0], [-128.7, 100.0],
  [-117.6, 101.6], [-104.4, 104.7], [-100.5, 106.0], [-97.2, 107.5],
  [-94.5, 109.2], [-92.0, 111.3], [-90.0, 113.4], [-88.3, 115.6],
  [-87.4, 118.0],
]
const centralBeach: Pt[] = [
  [-41.1, 112.9], [-40.3, 110.5], [-38.9, 108.3], [-37.0, 106.2],
  [-34.9, 104.8], [-32.0, 103.5], [-28.8, 102.7], [-3.2, 96.9],
  [30.8, 93.3], [62.4, 92.7], [115.8, 91.4], [186.1, 95.2],
  [199.1, 98.6], [205.4, 100.9], [210.8, 103.2], [213.5, 105.0],
  [215.7, 106.9], [217.4, 108.9], [218.7, 110.7], [219.5, 112.7],
  [220.1, 114.9],
]
const easternBeach: Pt[] = [
  [253.6, 112.2], [255.2, 110.7], [257.0, 109.7], [258.5, 109.4],
  [260.1, 109.2], [261.6, 109.2], [263.1, 109.5], [301.9, 119.0],
  [389.0, 144.6], [402.0, 148.6], [414.7, 153.0], [421.9, 155.8],
  [429.0, 158.7], [441.9, 164.1],
]

// The sand and movement boundary cut across the landward side of each head.
export const shore: Pt[] = [
  ...westOfHead, westernHead[0], westernHead[westernHead.length - 1],
  ...westernBeach, marineHead[0], marineHead[marineHead.length - 1],
  ...centralBeach, raintreeHead[0], raintreeHead[raintreeHead.length - 1], ...easternBeach,
]
const mappedCoast = [...westOfHead, ...westernHead, ...westernBeach, ...marineHead, ...centralBeach, ...raintreeHead, ...easternBeach]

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
  if (path || onLinkway(x, z) || onPlayground(x, z) || onShelterFloor(x, z) || onSwingPad(x, z) || onShopApron(x, z)) return 'pavers'
  if (z < crossSection(landEdge, x)) return 'grass'
  return z <= crossSection(shore, x) ? 'sand' : 'pavers'
}

export const walk = WALK_RECT.eastcoastpark
export const eastEdge = {
  x: walk.maxX,
  cyclewayZ: crossSection(cycleway, walk.maxX),
  promenadeZ: crossSection(promenade, walk.maxX),
}
export const spawn = { x: -330, z: 76, face: Math.PI / 2 }
export const portal = { x: -345, z: 59, face: Math.PI / 2 }
export const arrival = { x: -338, z: 63, face: Math.PI / 2 }

// Area C, © OpenStreetMap contributors. Straighten the two buildings to the
// district axes and leave the west end of the linkway clear of the glazing.
const marine = { id: 427934673, no: '1000', x: -271.5, z: -46, w: 24, d: 76 }
const rental = { id: 172471285, no: '1030', x: 297, z: 43, w: 24, d: 14 }
export const shopBuildings = [marine, rental]
const marineFace = marine.x + marine.w / 2
const rentalFace = rental.z + rental.d / 2
export const shopAprons = [
  { x: marineFace + 2.5, z: marine.z, w: 5, d: marine.d },
  { x: rental.x, z: rentalFace + 2.5, w: rental.w, d: 5 },
]
const onShopApron = (x: number, z: number) =>
  shopAprons.some(a => Math.abs(x - a.x) <= a.w / 2 && Math.abs(z - a.z) <= a.d / 2)
const shopClearance = [...shopBuildings, ...shopAprons]

// The first three units lie within the walk limit. Stand outside each door.
const marineShops = [
  { key: 'ecp-coffee-bean', name: 'The Coffee Bean & Tea Leaf', kind: 'cafe', z: -16.3, color: ECP.coffeeBean },
  { key: 'ecp-tash-tish-tosh', name: 'Tash Tish Tosh', kind: 'food', z: -31.3, color: ECP.tash },
  // Keep the door 1.6 m north of the unit pin to clear the first linkway post.
  { key: 'ecp-east-coast-commune', name: 'East Coast Commune', kind: 'cafe', z: -47, color: ECP.commune },
] as const
export const shops = [
  ...marineShops.map(shop => ({
    ...shop, x: marineFace + 3.5, rank: 30, arrivalLookAt: { x: marineFace, z: shop.z }, yaw: Math.PI / 2,
  })),
  {
    key: 'ecp-go-cycling', name: 'GoCycling', kind: 'shop' as const, rank: 25,
    x: rental.x, z: rentalFace + 3.5, arrivalLookAt: { x: rental.x, z: rentalFace }, color: ECP.cycling, yaw: 0,
  },
]
export const coveMarkers = [
  { key: 'ecp-marine-cove', name: 'Marine Cove', x: -248, z: -34 },
  { key: 'ecp-raintree-cove', name: 'Raintree Cove', x: 80, z: 13 },
]
export const destinations = [
  ...coveMarkers,
  { key: 'ecp-siglap', name: 'Siglap Park Connector', x: 411, z: 72 },
  { key: 'ecp-playground', name: 'Marine Cove Playground', kind: 'park' as const, rank: 45, x: tower.x + 4, z: tower.z + 4 },
  { key: 'ecp-hut-20c', name: 'Hut 20C', kind: 'venue' as const, rank: 25, x: hut[0], z: hut[1] },
  ...shops,
]

/** First shoreline segment whose east endpoint reaches x. The shore runs strictly west to east. */
export function shoreZAt(x: number) {
  let first = 1, end = shore.length
  while (first < end) {
    const mid = Math.floor((first + end) / 2)
    if (x <= shore[mid][0]) end = mid
    else first = mid + 1
  }
  if (first === shore.length) return shore[first - 1][1]
  const [ax, az] = shore[first - 1], [bx, bz] = shore[first]
  return az + (bz - az) * Math.max(0, (x - ax) / (bx - ax))
}

export const isWater = (x: number, z: number) => z > shoreZAt(x) - 1

export const CHUNK_SIZE = 128
export const CHUNK_COUNT = Math.ceil((walk.maxX - walk.minX) / CHUNK_SIZE)
export const chunkAt = (x: number) => Math.min(CHUNK_COUNT - 1, Math.max(0, Math.floor((x - walk.minX) / CHUNK_SIZE)))

// The 2017 linkway heads east from the glazed pavilion and ends clear of the play equipment.
export const linkway = { x: -222.65, z: -30.44, yaw: -0.36, length: 75, width: 3.3 }
const linkCos = Math.cos(linkway.yaw), linkSin = Math.sin(linkway.yaw)

function onLinkway(x: number, z: number, endMargin = 0, sideMargin = 0) {
  const dx = x - linkway.x, dz = z - linkway.z
  return Math.abs(dx * linkCos - dz * linkSin) <= linkway.length / 2 + endMargin &&
    Math.abs(dx * linkSin + dz * linkCos) <= linkway.width / 2 + sideMargin
}

export const linkwayPosts = Array.from({ length: 16 }, (_, i) => -36.5 + i * 4.9).flatMap(along =>
  [-1.6, 1.6].map(side => ({
    x: linkway.x + along * Math.cos(linkway.yaw) + side * Math.sin(linkway.yaw),
    z: linkway.z - along * Math.sin(linkway.yaw) + side * Math.cos(linkway.yaw),
  })),
)

export const trees = Array.from({ length: 96 }, (_, i) => {
  const row = i % 4
  const x = walk.minX + 10 + Math.floor(i / 4) * 32 + 8 * Math.sin(i * 2.9)
  const palm = row === 1
  const z = palm ? crossSection(landEdge, x) - 1.3 : crossSection(cycleway, x) - 11 - row * 16 - 6 * Math.sin(i * 2)
  return { x, z, palm }
}).filter(({ x, z }) =>
  !onLinkway(x, z, 1, 0.85) && !onPlayground(x, z) && !onShelterFloor(x, z) && !onSwingPad(x, z) &&
  !shopClearance.some(a => Math.abs(x - a.x) < a.w / 2 + 2 && Math.abs(z - a.z) < a.d / 2 + 2) &&
  !paths.some(path => onPath(path, x, z)),
)

export const benches = [-314, -213, -91, 33, 153, 272, 380].map(x => ({
  x, z: crossSection(landEdge, x) - 2.2, w: 1.95, h: 0.535, yaw: 0,
}))

export function colliders(): AABB[] {
  const out = portalColliders(portal.x, portal.z, portal.face)
  out.push(...playColliders(), ...shelterColliders)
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
  for (const { x, z, w, d } of shopBuildings) {
    out.push({ min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, 3.9, z + d / 2] })
  }
  for (const { x, z } of linkwayPosts) out.push({ min: [x - 0.18, 0, z - 0.18], max: [x + 0.18, 3.2, z + 0.18] })
  for (const { x, z } of coveMarkers) {
    out.push({ min: [x - 2, 0, z - 2.3], max: [x + 2, 1.1, z - 1.7] })
  }
  for (const { x, z, radius, height } of [siglapFingerpost, siglapLamp]) {
    out.push({ min: [x - radius, 0.06, z - radius], max: [x + radius, 0.06 + height, z + radius] })
  }
  return out
}

export const coastMap: OsmDistrict = {
  attribution: '© OpenStreetMap contributors, ODbL', snapshot: '2026-11-26',
  origin: { lat: 1.3018, lon: 103.9153 }, rotation: -Math.PI / 9,
  buildings: [
    ...shopBuildings.map(({ id, no, x, z, w, d }): OsmBuilding => ({
      id, no, kind: 'block', levels: 1, height: 3.9, minHeight: 0, street: 'East Coast Parkway',
      poly: [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]],
    })),
    { id: 764400520, kind: 'pavilion', levels: 1, height: pavilionRoof, minHeight: 0, street: null, no: null, poly: pavilion },
    { id: 5967869581, kind: 'pavilion', levels: 1, height: hutRoof.height, minHeight: 0, street: null, no: null, poly: hutRoof.poly },
  ],
  roads: paths, trees: [], busStops: [], entrances: [], crossings: [], lamps: [], signals: [],
  areas: [
    { id: 19580129, kind: 'park', poly: [[-455, -100], [441.9, -100], ...mappedCoast.slice().reverse()] },
    { id: 692845675, kind: 'water', poly: [...mappedCoast, [441.9, 330], [-455, 330]] },
  ],
}
