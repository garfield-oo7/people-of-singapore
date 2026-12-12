import { bench, east, lane, north, plot, south, street, treesAt, west } from '../heritage/layout'
import { bay, shop } from '../heritage/shops'
import type { Pt } from '../osm'

// Simplified © OpenStreetMap contributors (ODbL), local metres from the
// Seng Poh Road / Seng Poh Lane junction at 1.2846316, 103.8326049.
export const rotation = 0.907
export const spawn = { x: 9, z: 16, face: Math.PI + 0.83 }
export const portal = { x: 22, z: 0.5, face: west }
export const arrival = { x: 18.4, z: 0.5, face: west }
export const paths = [
  street(12, [6, -147], [4, -70], [4, 0], [5, 71], [6, 155]),
  street(8, [-45, -59], [-6, -68], [141, -68]),
  street(7, [-45, -59], [-135, 59]),
  street(5, [4, 0], [146, 0]),
  street(8, [5, 71], [144, 71]),
  lane(3, [41, -62], [41, 65]),
  lane(3, [41, -22], [135, -22]),
  lane(3, [41, 25], [135, 25]),
  lane(3, [-3, -30], [-22, -30], [-35, -17]),
  lane(4, [-3, 0], [-36, 0], [-49, 12], [-85, 19]),
  lane(3, [-18, -48], [-18, 54]),
  lane(4, [-96, 25], [-39, 68], [-6, 67]),
]
// Relation 21297472 preserves the market's diagonal west elevation and open light well.
// Only the stalls are solid at street level. The upper deck spans the pedestrian aisles.
export const market: Pt[] = [
  [-95, 19],
  [-44, -49],
  [-34, -53],
  [-27, -58],
  [-20, -57],
  [-14, -52],
  [-6, -37],
  [-6, 43],
  [-14, 43],
  [-8, 47],
  [-5, 54],
  [-6, 60],
  [-12, 66],
  [-20, 67],
  [-27, 63],
  [-30, 57],
  [-29, 50],
  [-38, 62],
]
export const court: Pt[] = [
  [-60, 15],
  [-60, 11],
  [-33, -26],
  [-28, -24],
  [-28, 27],
  [-33, 33],
  [-36, 33],
]
export const buildings = [
  plot('flat', 14, -60, 39, -4, west, 9, 3),
  plot('flat', 14, 5, 39, 62, west, 9, 3),
  plot('flat', 13, 78, 39, 135, west, 9, 3),
  plot('flat', 13, -99, 76, -76, south, 10, 3),
  plot('flat', 81, -99, 166, -76, south, 12, 3),
  plot('flat', 44, -60, 136, -34, north, 14, 3),
  plot('flat', 44, 40, 136, 63, south, 14, 3),
  plot('flat', 45, 78, 138, 108, north, 14, 3),
  plot('stall', 44, 12, 65, 20, north, 4, 1),
  plot('stall', 44, -19, 65, -10, south, 4, 1),
  plot('stall', 44, 28, 61, 33, north, 4, 1),
  plot('stall', 44, -31, 61, -27, south, 4, 1),
  plot('block', -68, -126, -9, -76, south, 10, 4),
  plot('block', -92, -76, -61, -46, east, 5, 4),
  plot('block', -117, -35, -86, -4, east, 5, 4),
  plot('block', -114, 47, -74, 93, north, 7, 4),
  plot('block', -68, 80, -32, 126, north, 6, 4),
  plot('block', 14, -138, 77, -107, south, 9, 3),
  plot('stall', -15, -26, -10, -6, east, 4, 1),
  plot('stall', -25, -26, -20, -6, west, 4, 1),
  plot('stall', -15, 6, -10, 35, east, 6, 1),
  plot('stall', -25, 6, -20, 35, west, 6, 1),
  plot('stall', -35, -45, -16, -40, south, 4, 1),
  plot('stall', -37, 40, -16, 45, north, 4, 1),
  plot('stall', -52, -25, -46, -14, east, 3, 1),
  plot('stall', -68, -5, -61, 6, east, 3, 1),
  plot('stall', -81, 13, -66, 18, south, 3, 1),
  plot('stall', -63, 24, -55, 29, north, 2, 1),
]
export const columns: Pt[] = []
for (const x of [-7.4, -27]) for (let z = -35; z <= 37; z += 8) columns.push([x, z])
for (let i = 0; i < 9; i++) columns.push([-89 + i * 5.4, 16 - i * 7.1], [-85 + i * 5.7, 23 + i * 4.25])
// The main entrance turns the corner at the north end of the market.
export const rotunda = { x: -23, z: -42, radius: 17.6, yaw: 2.32 }
export function marketFront(distance: number, angle = rotunda.yaw) {
  return { x: rotunda.x + Math.sin(angle) * distance, z: rotunda.z + Math.cos(angle) * distance }
}
export const entranceColumns: Pt[] = [-0.82, -0.49, -0.22, 0.22, 0.49, 0.82].map(offset => {
  const { x, z } = marketFront(rotunda.radius - 1.1, rotunda.yaw + offset)
  return [x, z]
})
columns.push(...entranceColumns)
export const landmarks = [
  { key: 'tiongmarket', name: 'Tiong Bahru Market', x: -2, z: -60, arrivalLookAt: { ...marketFront(rotunda.radius), height: 4.9 } },
  { key: 'courtyard', name: 'Market courtyard', x: -36, z: 5 },
  { key: 'sengpoh', name: 'Seng Poh Lane', x: 53, z: 6 },
  { key: 'enghoon', name: 'Eng Hoon Street', x: 32, z: -73 },
  { key: 'engwatt', name: 'Eng Watt Street', x: 20, z: 65 },
]
// Blocks 57 and 56 along Eng Hoon, then 58 and 71 on Seng Poh Road and 69 on the lane.
export const shops = [
  shop('littleelephant', 'Little Elephant SG Thai Bistro', 'food', bay(buildings[3], 69.5)),
  shop('tiongbahrubakery', 'Tiong Bahru Bakery', 'cafe', bay(buildings[4], 87.1)),
  shop('mercimarcel', 'Merci Marcel', 'food', bay(buildings[4], 94.6)),
  shop('oldtiongbahru', 'Old Tiong Bahru Bak Kut Teh', 'food', bay(buildings[0], -8)),
  shop('tianns', "TIANN'S", 'cafe', bay(buildings[1], 29.4)),
  shop('porkee', 'Por Kee Eating House 1996', 'food', bay(buildings[8], 58.3), 1.6),
]
export const destinations = [...landmarks, ...shops.map(({ stop }) => stop)]
export const benches = [bench(-35, 20, north), bench(-43, -5, south), bench(12, 32, west), bench(34, -73, south), bench(56, 66, north)]
export const tables: Pt[] = [
  [-33, 13],
  [-40, 13],
  [-48, 12],
  [-34, -10],
  [49, 8],
  [58, 8],
  [49, -6],
  [58, -6],
]
export const trees = treesAt(
  [-38, 7],
  [-50, 16],
  [-32, -15],
  [-31, 24],
  [-3, 23],
  [-3, -17],
  [-3, 42],
  [11.5, -29],
  [11.6, 42],
  [11.5, -53],
  [16, 66],
  [36, 66],
  [64, 66],
  [83, 66],
  [106, 66],
  [20, -73],
  [52, -73],
  [70, -73],
  [89, -73],
  [111, -73],
  [-16, -62],
  [-40, -55],
  [-54, -35],
  [-72, -13],
  [-91, 10],
  [-101, 36],
  [-74, 41],
  [-54, 58],
  [-36, 71],
  [-11, 73],
  [-23, 94],
  [-8, 107],
  [75, 9],
  [96, 12],
  [110, 17],
  [75, -11],
  [96, -13],
  [110, -10],
)
export const crossings: Pt[] = [
  [4, -5],
  [4, -59],
  [5, 62],
]
export const lamps: Pt[] = [
  [-3, 15],
  [-3, -39],
  [11, 21],
  [11, 56],
  [11, -12],
  [11, -46],
  [-2, 79],
  [12, 99],
  [25, -73],
  [61, -73],
  [98, -73],
  [25, 66],
  [48, 66],
  [98, 66],
  [71, 4],
  [100, 4],
  [-50, -61],
  [-80, -17],
  [-93, 29],
  [-47, 66],
]
export const signs = [
  { name: 'Seng Poh Rd', x: 12.2, z: 6, yaw: south },
  // Mount below the Bak Kut Teh fascia so it clears both sightlines from Seng Poh Road.
  { name: 'Seng Poh Lane', x: 13.78, z: -4.06, yaw: west, y: 2.35 },
  { name: 'Eng Hoon St', x: 12.3, z: -61, yaw: south },
  { name: 'Eng Watt St', x: 13.2, z: 65, yaw: north },
]
