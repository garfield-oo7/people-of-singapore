import { bench, east, lane, north, plot, south, street, treesAt, west } from '../heritage/layout'
import { bay, shop } from '../heritage/shops'
import type { Pt } from '../osm'

// Simplified from © OpenStreetMap contributors (ODbL). Local metres from
// 1.310386, 103.902663. Koon Seng Rd runs NE from Joo Chiat Rd along −Z.
export const rotation = 0.936
export const spawn = { x: 2.2, z: 43, face: Math.PI + 0.53 }
export const portal = { x: 6.4, z: 56.5, face: north }
export const arrival = { x: 6.4, z: 52.8, face: Math.PI + 0.5 }
export const park: Pt[] = [
  [-79, -28],
  [-79, -84],
  [-72, -90],
  [-9, -89],
  [-10, -34],
  [-16, -28],
]
export const tables: Pt[] = [
  [-29, -40],
  [-23, -43],
]
export const paths = [
  street(8.2, [0, 125], [0, -24], [1, -95], [2, -155]),
  street(9.4, [-153, 87], [0, 88], [150, 88]),
  street(7.2, [-140, -22], [0, -24], [132, -24]),
  street(6, [73, -85], [154, -85]),
  lane(2.5, [-16, -24], [-16, -36], [-24, -47], [-62, -47], [-69, -58], [-68, -80], [-20, -80], [-16, -72], [-16, -36]),
  lane(3.5, [37, 56], [38, -24]),
  lane(3.4, [17, 55], [100, 58]),
  lane(3, [-100, -92], [1, -95]),
  lane(3.6, [-42, -22], [-42, 55]),
  lane(3.4, [1, -83], [38, -83]),
]
// The two opposing rows are different lengths. Odd numbers 1–25 run all
// the way to Tembeling, even numbers 2–16 end at the short return terrace.
export const buildings = [
  plot('peranakan', -39, -17, -11, 53, east, 13),
  plot('peranakan', 9, 12, 35, 51, west, 8),
  plot('terrace', -74, -16, -46, 9, north, 5),
  plot('terrace', -74, 15, -46, 51, west, 6),
  plot('terrace', 10, -17, 75, 5, north, 13),
  plot('terrace', 41, 9, 64, 51, west, 9),
  plot('shop', -74, 58, -7, 80, south, 10),
  plot('shop', 5, 66, 78, 81, south, 14),
  plot('shop', -88, 95, -13, 117, north, 11),
  plot('shop', 12, 95, 94, 117, north, 13),
  plot('terrace', 14, -74, 36, -31, west, 7),
  plot('terrace', 40, -51, 89, -30, south, 8),
  plot('block', 40, -100, 64, -57, west, 4, 4),
  plot('terrace', -36, -116, -14, -101, south, 4),
  plot('block', -72, -120, -39, -102, south, 6, 3),
  plot('terrace', 21, -131, 64, -108, south, 7),
  plot('block', -123, -122, -82, -32, east, 11, 4),
  plot('terrace', -108, -16, -85, 49, east, 10),
  plot('terrace', 83, 8, 108, 53, west, 7),
]
export const landmarks = [
  { key: 'koonseng', name: 'Koon Seng Road', x: -6.6, z: 28 },
  { key: 'tembeling', name: 'Tembeling Road', x: 13, z: -19 },
  { key: 'joochiat', name: 'Joo Chiat Road', x: -18, z: 82.4 },
  { key: 'koonsengpark', name: 'Koon Seng Park', x: -25, z: -47 },
  { key: 'eastlane', name: 'Tembeling back lane', x: 38, z: 34 },
]
// Joo Chiat Road, in street-number order. The even side has a narrower pavement.
export const shops = [
  shop('joochiatbanhmi', 'Joo Chiat Banh Mi Ca Phe', 'cafe', bay(buildings[6], -71)),
  shop('cheeseshop', 'The Cheese Shop', 'shop', bay(buildings[6], -58.8)),
  shop('vintagetale', 'A Vintage Tale', 'shop', bay(buildings[6], -30.7)),
  shop('grafunkt', 'Grafunkt', 'shop', bay(buildings[8], -22.2), 1.55),
  shop('olsen', 'Olsen Bakehouse', 'cafe', bay(buildings[7], 44.9), 1.55),
  shop('helloarigato', 'Hello Arigato', 'cafe', bay(buildings[9], 58.3), 1.55),
  shop('dickson', 'Dickson Nasi Lemak', 'food', bay(buildings[9], 73.6), 1.55),
]
export const destinations = [...landmarks, ...shops.map(({ stop }) => stop)]
export const benches = [bench(-7, 55, east), bench(9, -37, west), bench(-24, -29, south), bench(69, 20, west)]
export const trees = treesAt(
  [-6, 45],
  [5.9, 32],
  [-6, 12],
  [6.2, 7],
  [-6.1, -10],
  [-7, -35],
  [-6, -63],
  [8, -59],
  [8, -79],
  [-19, -29],
  [-38, -28],
  [-54, -29],
  [-67, -28],
  [-72, -44],
  [-64, -56],
  [-58, -75],
  [-40, -62],
  [-35, -40],
  [-27, -73],
  [-59, 55],
  [-27, 56],
  [15, 60],
  [46, 60],
  [65, 60],
  [70, 35],
  [71, 12],
  [-32, 93],
  [31, 93],
  [-69, 93],
  [70, -59],
)
export const crossings: Pt[] = [
  [0, -16],
  [0, 79],
]
export const lamps: Pt[] = [
  [-5, 37],
  [5, 18],
  [-5, -1],
  [5, -31],
  [-5, -53],
  [6, -87],
  [-24, 82],
  [-53, 82],
  [31, 93.5],
  [61, 93.5],
  [34, -19],
  [-47, -17],
]
export const signs = [
  { name: 'Koon Seng Park', x: -21.6, z: -29.1, yaw: south },
  { name: 'Koon Seng Rd', x: -6.4, z: 52, yaw: south },
  { name: 'Tembeling Rd', x: 6.8, z: -18.3, yaw: south },
  { name: 'Joo Chiat Rd', x: -6.3, z: 81, yaw: north },
]
