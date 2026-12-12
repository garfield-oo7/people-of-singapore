import type { Surface } from '../../districts/active'
import { portalColliders, type AABB } from '../../layout'
import { footprintColliders } from '../../traffic/footprint'
import { shop } from '../heritage/shops'
import type { Pt } from '../osm'

// Simplified © OpenStreetMap contributors, ODbL. Metres from 1.3020268, 103.8593184.
// +Z follows Bussorah Street (30527028). The service lane (486059605) is the
// only through connection from Haji Lane to Arab Street inside this window.
export const rotation = -0.621
export const spawn = { x: 0, z: 43, face: Math.PI }
export const portal = { x: 4, z: 58, face: -Math.PI / 2 }
export const arrival = { x: 0, z: 58, face: Math.PI }
export const landmarks = [
  { key: 'mosque', name: 'Sultan Mosque', x: -3, z: 0 },
  { key: 'bussorah', name: 'Bussorah Street', x: 0, z: 35 },
  { key: 'arab', name: 'Arab Street', x: -60, z: 52 },
  { key: 'haji', name: 'Haji Lane', x: -104, z: 42 },
  { key: 'baghdad', name: 'Baghdad Street', x: -17, z: 94 },
]

export const paths: { pts: Pt[]; width: number; foot: boolean }[] = [
  {
    pts: [
      [0, 0],
      [0, 99.5],
    ],
    width: 12,
    foot: true,
  },
  {
    pts: [
      [0, 99.5],
      [-0.8, 194],
    ],
    width: 7,
    foot: false,
  },
  {
    pts: [
      [-108, -37],
      [-96.4, 197],
    ],
    width: 4.7,
    foot: true,
  },
  {
    pts: [
      [-73, -30],
      [-62.2, 100],
      [-56, 192],
    ],
    width: 8.2,
    foot: false,
  },
  {
    pts: [
      [-101, 105],
      [-62.2, 100],
    ],
    width: 4,
    foot: true,
  },
  {
    pts: [
      [-62.2, 100],
      [-28.4, 98.2],
      [0, 99.5],
      [55, 107.4],
    ],
    width: 6.8,
    foot: false,
  },
  {
    pts: [
      [-69.7, 8.3],
      [-32, 4],
      [0, 0],
      [27.4, -19.4],
    ],
    width: 5,
    foot: true,
  },
  {
    pts: [
      [-32, 4],
      [-28.4, 98.2],
    ],
    width: 4,
    foot: true,
  },
]
export function surface(x: number, z: number): Surface {
  for (const { pts, width, foot } of paths) {
    if (foot) continue
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        dx = pts[i][0] - a,
        dz = pts[i][1] - b
      const t = Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)))
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 <= width ** 2 / 4) return 'asphalt'
    }
  }
  return 'pavers'
}

// Terrace fronts follow the street slope. Shared rear walls keep the deep
// lots closed. Use the same outlines for map, facades and collision.
const haji = (z: number) => -106.1 + 0.049 * z
const arab = (z: number) => -70.5 + 0.082 * z
const muscat = (z: number) => -32.1 + 0.038 * z
function row(front: (z: number) => number, offset: number, back: number, start: number, end: number) {
  const a = front(start) + offset,
    b = front(end) + offset
  const poly: Pt[] = [
    [a, start],
    [b, end],
    [back, end],
    [back, start],
  ]
  return { poly, start, end, back, face: Math.sign(a - back), x: (z: number) => front(z) + offset }
}
export const terraces = [
  row(haji, -3, -130, -32, 187),
  row(haji, 3, -87, -32, 101),
  row(haji, 3, -87, 109, 187),
  row(arab, -8, -87, -32, 96),
  row(arab, -8, -87, 108, 187),
  row(arab, 8, -45, 14, 92),
  row(arab, 8, -19, 108, 187),
  row(muscat, -4, -45, 14, 92),
  row(muscat, 4, -18, 10, 92),
  row(() => 0, -8, -18, 10, 92),
  row(() => 0, 8, 46, 2, 94),
  row(() => 0, -8, -19, 108, 187),
  row(() => 0, 8, 46, 112, 187),
]
// Sign bays and the mesh share the same spacing and awning overhang.
export function frontage(row: (typeof terraces)[number], index: number) {
  const length = row.end - row.start
  const count = Math.round(length / (index < 3 ? 5.2 : 6.2))
  return { count, width: length / count, awning: index < 3 ? 0.75 : 1.37 }
}

function bay(index: number, along: number) {
  const row = terraces[index]
  const { width, awning } = frontage(row, index)
  const z = row.start + (Math.floor((along - row.start) / width) + 0.5) * width
  const slope = (row.x(row.end) - row.x(row.start)) / (row.end - row.start)
  const yaw = row.face * Math.PI / 2 + Math.atan(slope)
  return { x: row.x(z), z, yaw, width, awning }
}

export const shops = [
  shop('frenchamerican', 'The French American Bakery', 'cafe', bay(0, 46.3)),
  shop('fattchoy', 'Fatt Choy Eating House', 'food', bay(2, 136.3)),
  shop('tokoaljunied', 'Toko Aljunied', 'shop', bay(3, 28.8)),
  shop('mahaco', 'Mahaco Impex', 'shop', bay(4, 109.5)),
  shop('royalfabrics', 'Royal Fabrics', 'shop', bay(5, 32.2)),
  shop('tabbouleh', 'Tabbouleh Lebanese Restaurant', 'food', bay(9, 29.6)),
  shop('wardah', 'Wardah Books', 'shop', bay(9, 44.9)),
  shop('konditori', 'Konditori Artisan Bakes', 'cafe', bay(10, 42.5)),
  shop('positano', 'Positano Risto', 'food', bay(11, 117.5)),
  shop('alaturka', 'Alaturka', 'food', bay(12, 117.9)),
]
export const destinations = [...landmarks, ...shops.map(({ stop }) => stop)]

// The mosque (155990076) faces obliquely onto Muscat Street.
export const mosque = { name: 'MASJID SULTAN', x: -17, z: -39, yaw: 0.54 }
export function mosquePoint(x: number, z: number): Pt {
  const c = Math.cos(mosque.yaw),
    s = Math.sin(mosque.yaw)
  return [mosque.x + x * c + z * s, mosque.z - x * s + z * c]
}
const mosqueBody = [mosquePoint(-16, -25), mosquePoint(16, -25), mosquePoint(16, 25), mosquePoint(-16, 25)]
const entrance = [mosquePoint(-4.4, 24), mosquePoint(4.4, 24), mosquePoint(4.4, 27.3), mosquePoint(-4.4, 27.3)]

export const buildings = [
  ...terraces.map(({ poly }) => ({ poly })),
  { poly: mosqueBody },
  { poly: entrance },
]
export const benches = [
  [-5, 28],
  [5, 39],
  [-5, 68],
  [5, 84],
  [-72, 56],
  [-54, 130],
].map(([x, z]) => ({
  x,
  z,
  yaw: x > 0 || z === 130 ? -Math.PI / 2 : Math.PI / 2,
  w: 2,
  h: 0.47,
}))
export const trees = [
  [-17, -3],
  [12, -4],
  [-46, 10],
  [-5, 25],
  [5, 36],
  [-5, 65],
  [5, 81],
  [-73, 53],
  [-54, 127],
  [13, 96],
].map(([x, z]) => ({ x, z }))
export const lamps: Pt[] = [
  [-5, 8],
  [5, 8],
  [-5, 31],
  [5, 42],
  [-5, 71],
  [5, 87],
  [-5, 115],
  [5, 145],
  [-75, 15],
  [-62, 34],
  [-72, 60],
  [-58, 84],
  [-66, 123],
  [-12, 94],
  [-37, 94],
]
export function colliders() {
  const out: AABB[] = portalColliders(portal.x, portal.z, portal.face)
  out.push(...footprintColliders(mosqueBody, 0, 11), ...footprintColliders(entrance, 0, 13))
  for (const { start, end, back, x } of terraces) {
    for (let z = start; z < end; z += 5) {
      const next = Math.min(z + 5, end)
      out.push({ min: [Math.min(back, x(z), x(next)), 0, z], max: [Math.max(back, x(z), x(next)), 9, next] })
    }
  }
  function block(x: number, z: number, w: number, d: number, h: number) {
    out.push({ min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, h, z + d / 2] })
  }
  for (const { x, z } of trees) block(x, z, 0.8, 0.8, 4)
  for (const { x, z, w } of benches) block(x, z, 0.62, w, 1)
  for (const [x, z] of lamps) block(x, z, 0.3, 0.3, 4)
  return out
}
