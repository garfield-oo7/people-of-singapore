import { WALK_RECT } from '@shared/net/config'
import type { Surface } from '../../districts/active'
import { portalColliders, type AABB } from '../../layout'
import { insidePoly } from '../field'
import type { OsmRoad, Pt } from '../osm'

// Simplified © OpenStreetMap contributors, ODbL. Metres from 1.2486548, 103.8220335.
// +Z follows bridge ways 689911755, 689911760 and 42067600 towards the southwest.
export const shore: Pt[] = [
  [-166, 0],
  [-147, -7],
  [-129, -12],
  [-110, -14],
  [-94, -13.6],
  [-64, -8.1],
  [-39, -0.8],
  [-23.4, 7.9],
  [-14.4, 12.8],
  [-4.1, 18.4],
  [0.2, 20],
  [6.7, 19.3],
  [9.9, 16.6],
  [13.5, 13.5],
  [28.7, 14.6],
  [60, 18],
  [69, 22.6],
  [78, 22.1],
  [88, 17.6],
  [100, 6.5],
  [117, -12.6],
  [135, -29],
  [155, -43],
]
export const mainland: Pt[] = [...shore, [155, -180], [-166, -180]]
export const island: Pt[] = [
  [-42.6, 82.9],
  [-40.4, 72.1],
  [-35.8, 63.2],
  [-32.2, 61.8],
  [-27.6, 62.3],
  [-26.1, 67],
  [-31.7, 81.8],
  [-17.7, 82.8],
  [2.5, 80.7],
  [15.7, 76.3],
  [38.6, 75.3],
  [51.6, 69.6],
  [67.7, 72.7],
  [93.5, 76.8],
  [106, 74.3],
  [128, 80],
  [138, 80.3],
  [144, 69],
  [146, 53],
  [149, 50],
  [155, 54],
  [156, 59],
  [151, 78],
  [146, 86],
  [138, 93],
  [126, 99],
  [59, 110],
  [15, 118],
  [-2, 119.7],
  [-15, 119.5],
  [-28, 115.5],
  [-37, 107.3],
  [-41, 92.6],
]
export const towers = [
  { x: -9.3, z: 107.4, width: 10.6, height: 15 },
  { x: 8.9, z: 102.3, width: 10.6, height: 15 },
]
export const spawn = { x: 0, z: -6, face: 0 }
export const arrival = { x: 0, z: -10, face: 0 }
export const portal = { x: -1.5, z: -19, face: 0 }
// 82 Palawan Beach Walk, OSM n6417350987. The shop opens onto the sand.
export const beachShop = { name: '7-Eleven', x: -80.7, z: -41.1, w: 14, d: 10, height: 3.8 }
const shopFront = beachShop.z + beachShop.d / 2
export const destinations = [
  { key: 'palawan-beach', name: 'Palawan Beach', x: 28, z: 4 },
  { key: 'palawan-bridge', name: 'Palawan Suspension Bridge', x: 0, z: -1 },
  { key: 'palawan-lookout', name: 'Palawan Viewing Towers', x: 0, z: 92, arrivalLookAt: { x: 0, z: 105, height: 6.5 } },
  { key: 'palawan-point', name: 'Southernmost Point of Continental Asia', x: 1, z: 114 },
  {
    key: 'palawan-7-eleven', name: beachShop.name, kind: 'shop' as const, rank: 25,
    x: beachShop.x, z: shopFront + 7, arrivalLookAt: { x: beachShop.x, z: shopFront },
  },
]
export const deckLength = 89.3
export const halfDeck = 1.6
export const sandY = 0.16
export function deckY(z: number) {
  if (z < 16) return sandY + (2 * Math.max(0, z)) / 16
  if (z > 80) return sandY + (2 * Math.max(0, deckLength - z)) / (deckLength - 80)
  return sandY + 0.9 + 1.1 * ((z - 48) / 32) ** 2
}
const onDeck = (x: number, z: number) => Math.abs(x) <= halfDeck && z >= 0 && z <= deckLength
export const ground = (x: number, z: number) => (onDeck(x, z) ? deckY(z) : sandY)
export const isWater = (x: number, z: number) =>
  !onDeck(x, z) && !(z < 23 && insidePoly(x, z, mainland)) && !(z > 49 && insidePoly(x, z, island))

function trail(id: number, width: number, pts: Pt[], name: string | null = null): OsmRoad {
  return { id, kind: 'footway', name, width, pts, lanes: 1, oneway: false, alley: false }
}
export const paths = [
  trail(
    42067600,
    2 * halfDeck,
    [
      [0, 0],
      [0, deckLength],
    ],
    destinations[1].name,
  ),
  trail(684974315, 3.2, [
    [0, 0],
    [-1.5, -12.1],
    [-0.8, -26.7],
    [3.6, -43.5],
  ]),
  trail(528597455, 4.2, [
    [-120, -68],
    [-46, -58],
    [3.6, -43.5],
    [22, -39],
    [44, -39.5],
    [74, -51],
    [125, -57],
  ]),
  trail(166442667, 3.2, [
    [0, deckLength],
    [0, 97],
    [0.6, 104],
    [0.9, 111],
    [1.6, 117],
  ]),
  trail(689975803, 2.8, [
    [0.9, 111],
    [8.4, 110.3],
    [14.4, 108.6],
    [24.5, 99],
    [41, 99.2],
    [64, 91.6],
    [79, 95.2],
    [116, 90],
  ]),
]
export function surface(x: number, z: number): Surface {
  if (onDeck(x, z) || Math.hypot(x - portal.x, z - portal.z) < 7.2) return 'pavers'
  for (const { pts, width } of paths) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        dx = pts[i][0] - a,
        dz = pts[i][1] - b
      const t = Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)))
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < width ** 2 / 4) return 'pavers'
    }
  }
  return z < -30 && !onShopBeach(x, z) ? 'grass' : 'sand'
}
export const shopBeach = { left: beachShop.x - 10, right: beachShop.x + 10, back: beachShop.z }
const onShopBeach = (x: number, z: number) => x >= shopBeach.left && x <= shopBeach.right && z >= shopBeach.back
export const groves = [
  [-31, 86],
  [-25, 89],
  [-23, 100],
  [-34, 100],
  [-18, 110],
  [-15, 90],
  [-8, 85],
  [10, 85],
  [20, 83],
  [22, 88],
  [35, 84],
  [46, 80],
  [48, 95],
  [68, 82],
  [79, 85],
  [95, 82],
  [-37, -10],
  [-26, -18],
  [-48, -19],
  [47, -18],
  [30, -16],
  [38, -19],
  [-66, -22],
].map(([x, z]) => ({ x, z }))
export const parasols = [
  [-18, 6],
  [-24, 1],
  [-34, -4],
  [17, 4],
  [22, 8],
  [37, 7],
  [49, 9],
  [55, 4],
  [74, 13],
]
export const trees = [
  [-6, -3],
  [9, 0],
  [-10, 6],
  [12, 7],
  [-19, 2],
  [-15, -11],
  [16, -9],
  [-19, 91],
  [15, 87],
  [-8, 87],
  [7, 91],
  [-12, 86],
  [21, 91],
  [-24, 93],
  [27, 89],
  [-28, 106],
  [17, 110],
  ...Array.from({ length: 45 }, (_, i) => [-111 + i * 5, -29 + 5 * Math.sin(i * 6.1) - 4 * Math.cos(i * 3.7)]),
  ...Array.from({ length: 23 }, (_, i) => [32 + i * 4, 85 + 3 * Math.cos(i * 2.7)]),
]
  .filter(([x, z]) => Math.abs(x) > 5 && !isWater(x, z) && surface(x, z) !== 'pavers')
  .filter(([x, z]) => Math.abs(x - beachShop.x) > beachShop.w / 2 + 2 || z < beachShop.z - beachShop.d / 2 || z > -17)
  .map(([x, z]) => ({ x, z }))
export const benches = [
  [-11, -16],
  [10, -16],
  [24, -11],
  [-17, 96],
  [35, 93],
].map(([x, z]) => ({
  x,
  z,
  w: 2,
  h: 0.47,
  yaw: 0,
}))
export const lamps: Pt[] = [
  [-4, -8],
  [4, -8],
  [-2.65, 4.8],
  [2.65, 4.8],
  [-4, 92],
  [4, 92],
  [-3, 112],
  [4, 112],
]
export const signs = [
  { x: 5.8, z: 4.8, name: 'PALAWAN BEACH', width: 4.7 },
  { x: -3.8, z: 95, name: 'SOUTHERNMOST POINT OF CONTINENTAL ASIA', width: 6 },
]

export function colliders() {
  const out: AABB[] = portalColliders(portal.x, portal.z, portal.face)
  const walk = WALK_RECT.sentosa
  // One vertical slice per metre follows the lagoon, including the inlet on the west of the islet.
  for (let x = walk.minX; x < walk.maxX; x++) {
    const mid = x + 0.5
    if (Math.abs(mid) < halfDeck) continue
    const cuts: number[] = []
    for (const ring of [mainland, island]) {
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = ring[i],
          [c, d] = ring[(i + 1) % ring.length]
        if (mid >= Math.min(a, c) && mid < Math.max(a, c)) cuts.push(b + ((mid - a) * (d - b)) / (c - a))
      }
    }
    cuts.sort((a, b) => a - b)
    for (let i = 1; i < cuts.length; i += 2) {
      out.push({ min: [x, -1, cuts[i] - 0.65], max: [x + 1, 4, (cuts[i + 1] ?? walk.maxZ + 1) + 0.65], movementOnly: true })
    }
  }
  for (const side of [-1, 1]) {
    const x = side * (halfDeck + 0.2)
    out.push({ min: [x - 0.29, -1, 0], max: [x + 0.29, 5, deckLength], movementOnly: true })
  }
  out.push({ min: [-2, -1, 119], max: [2, 4, walk.maxZ + 1], movementOnly: true })
  function block(x: number, z: number, w: number, d: number, h: number) {
    out.push({ min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, h, z + d / 2] })
  }
  for (const { x, z, width, height } of towers) block(x, z, width, width, height)
  block(beachShop.x, beachShop.z, beachShop.w, beachShop.d, sandY + beachShop.height)
  for (const [x, z] of parasols) block(x, z, 1.7, 0.88, 2.5)
  for (const { x, z } of groves) block(x, z, 1.1, 1.1, 4)
  for (const { x, z } of trees) block(x, z, 0.43, 0.43, 4)
  for (const { x, z, w } of benches) block(x, z, w, 0.62, 1)
  for (const [x, z] of lamps) block(x, z, 0.25, 0.25, 3)
  for (const { x, z, width } of signs) block(x, z, width, 0.3, 2)
  return out
}
