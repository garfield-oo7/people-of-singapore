import { C } from '@/lib/palette'
import { SG } from '../palette'

export const TANJONG_PAGAR_90 = 172814594
export const TANJONG_PAGAR_94 = 172814596
// The blue-tiled cafe at 92 Tanjong Pagar Road, Google Street View, June 2024.
export const CHAMPION_BOLO_BUN = 172814595

// KartaView 1887779193 (21 July 2023), counted from the four-storey facade at 120.
// Craig corner uses KartaView 1880927993 (20 July 2023).
export const westFinishes = new Map<number, readonly [string, string]>([
  // Contiguous frontages in both June 2024 panoramas, from Don-Don toward No. 96.
  [TANJONG_PAGAR_90, [C.WALL_WHITE, SG.SIGN_HERBAL_GREEN]],
  [CHAMPION_BOLO_BUN, [C.WALL_WHITE, SG.SIGN_HERBAL_GREEN]],
  // Eatbook, 21 October 2025: cream paint and timber shutters at No. 94.
  [TANJONG_PAGAR_94, [C.WALL_WHITE, C.WOOD]],
  [172814597, [C.BMTC_BLUE, SG.OXBLOOD]], // Blue wall observed at 96. Keep its baseline shutter colour.
  [172814085, [C.WALL_BUTTER, C.BMTC_BLUE]],
  [172814090, [C.FLAME, SG.PERANAKAN_TEAL]],
  [172814091, [C.WALL_WHITE, C.CONCRETE_AGED]],
  [172814092, [C.CONCRETE_AGED, C.KERB_BLACK]],
  [172814093, [C.WALL_WHITE, C.GLASS]],
  [172814094, [C.WALL_PINK, C.CONCRETE_AGED]],
  [172814097, [C.WALL_WHITE, C.KERB_BLACK]],
  [172814099, [C.CONCRETE_AGED, C.WOOD]],
  [172814116, [C.WALL_WHITE, C.WOOD]],
])
// The number 81 is legible at the red shutters in the same panorama.
export const eastShutters = new Map<number, string>([
  [81, SG.OXBLOOD],
  [83, SG.SIGN_NAVY],
  [85, C.STEEL], // pale grey in the June 2024 view of Cang-Ai
  [87, C.WALL_POWDER],
  [89, SG.SIGN_NAVY],
  [91, C.GLASS],
])
// The frontage beside the spawn is 112 Tanjong Pagar Road (OSM building way).
// The snapshot has no occupant here. Use an unsigned recessed glazed entrance.
export const SPAWN_SHOP = 172814091
export const MODERNIST = 172814097
export const CRAIG_CORNER = 172814173
// These corner units open onto a different road from their postal address.
// 43 wraps onto Cook Street (KartaView 1887720569); the long open side of
// the barbecue restaurant at 134 faces Craig Road (KartaView 1880927993).
export const frontageStreet = new Map([
  [172815268, 'Cook Street'],
  [172814116, 'Craig Road'],
])
// The ochre neighbour to the left of 120 has one upper floor, Flickr 15889480478.
export const TWO_STOREY = 172814099

// OSM w172814599, projected from the 23 Nov Overpass extract. The 2012 aerial
// (Flickr 7010848633) shows an occupied low link with an open ground approach.
export const PLAZA_DECK = [
  [-74.2, 59.8],
  [-69.6, 60.5],
  [-67, 42.4],
  [-95.8, 38.2],
  [-93, 19.6],
  [-41.9, 27],
  [-32.7, 36.4],
  [-30, 39.2],
  [-18.3, 51],
  [-21.4, 71.8],
  [-24.8, 71.3],
  [-26.4, 82.4],
  [-38.2, 80.7],
  [-36.4, 68.4],
  [-74.6, 62.8],
] as const

// OSM building:colour from the full-tag extract. HDB repaint follows Bob T, 2019.
export const towerFinish = new Map<number, string>([
  [393100847, SG.OASIA_SCREEN],
  [393100848, SG.GUOCO_GLASS],
  [463865741, SG.ORCHID_PODIUM],
  [463865740, SG.ORCHID_TOWER],
  [171979324, C.WALL_WHITE],
  [171979328, C.WALL_WHITE],
])

// OneMap 3D measuredheight, checked 24 Nov 2026. Keep OSM footprint rings.
// The Orchid ground part ends where its mapped tower part begins.
export const MODERNIST_HEIGHT = 19.57
export const towerHeights = new Map<number, number>([
  [171979324, 83.85],
  [171979328, 83.73],
  [463865740, 81.44],
  [463865741, 6.4],
  [171975666, 18.54], // Blk 6 market and food centre roof monitor
  [172815257, 17.01], // 32 Tras Street
])

// July 2023 KartaView panoramas, geolocated against the addressed OSM frontage.
// Each pair is render and shutter paint. The white-and-green canopy is continuous
// along the Duxton terraces; the shutters and pilaster paint change by address.
export const extensionFinishes = new Map<number, readonly [string, string]>([
  // 2 Craig Road, Flickr e4206c34 (2012): pale plaster, brown casements.
  [CRAIG_CORNER, [C.WALL_WHITE, C.WOOD]],
  // The adjoining frontage is pale with blue casements in the later Craig Road Street View.
  [172814227, [C.WALL_BUTTER, C.WALL_POWDER]],
  // Duxton Road 51–54 and 71–77, frame 1880733513.
  [172814472, [C.WALL_WHITE, C.WALL_WHITE]], [172814476, [C.WALL_WHITE, C.WALL_WHITE]],
  [172814480, [C.WALL_WHITE, C.KERB_BLACK]], [172814483, [C.WALL_WHITE, C.WOOD]],
  [172814541, [C.WALL_POWDER, C.GLASS]], [172814546, [C.WALL_WHITE, SG.OXBLOOD]],
  [172814548, [C.WALL_WHITE, C.WALL_WHITE]], [172814550, [C.WALL_WHITE, C.RAIL_GREEN]],
  [172814552, [C.WALL_WHITE, C.WOOD]], [172814554, [C.WALL_BUTTER, C.WOOD]],
  // Tras Street, frames 1887736057 and 1887735449.
  [172815269, [C.WALL_WHITE, C.WOOD]], [172815270, [C.WALL_WHITE, C.WOOD]],
  [172815272, [C.WALL_WHITE, SG.OXBLOOD]], [172815273, [C.WALL_WHITE, C.WALL_WHITE]],
  [172815274, [C.WALL_WHITE, C.WALL_WHITE]], [172815276, [C.WALL_WHITE, C.RAIL_GREEN]],
  [172892270, [C.WALL_WHITE, C.WALL_WHITE]], [172892273, [C.WALL_WHITE, C.WALL_WHITE]],
  [172892278, [C.WALL_WHITE, C.WOOD]], [172892310, [C.WALL_WHITE, SG.OXBLOOD]],
  [172815268, [C.WALL_WHITE, C.WALL_WHITE]], // no. 43, red fabric awnings on the Cook Street face
  // Tanjong Pagar Road around Cook Street, frames 1887720569 and 1887732921.
  [172814565, [C.CONCRETE_WARM, C.KERB_BLACK]], [172814571, [C.WALL_BUTTER, C.WALL_WHITE]],
  [172815278, [C.WALL_WHITE, SG.OXBLOOD]], [172815280, [C.WALL_WHITE, SG.OXBLOOD]],
  [172815282, [C.WALL_WHITE, SG.OXBLOOD]], [172815284, [C.WALL_WHITE, SG.OXBLOOD]],
])

// OneMap 3D roof-height checks. Only singular matches inside an addressed footprint.
// The game retains the OSM ring and constructs its own roof and floor heights.
export const roofChecks = new Map<number, number>([
  // Craig Road
  [172814561, 12.89], [172814591, 12.80],
  // Duxton Road
  [172814265, 10.86], [172814303, 11.34], [172814320, 12.16], [172814369, 11.02],
  [172814377, 10.86], [172814389, 9.71], [172814400, 10.45], [172814414, 10.29],
  [172814421, 12.14], [172814433, 12.15], [172814467, 9.12], [172814472, 9.01],
  [172814476, 9.46], [172814480, 9.46], [172814483, 9.54], [172814487, 12.96],
  [172814490, 14.39], [172814509, 14.08], [172814539, 16.65], [172814541, 16.62],
  [172814544, 15.40], [172814546, 14.03], [172814548, 13.87], [172814550, 13.75],
  [172814552, 13.71], [172814554, 13.61], [172814556, 13.54], [172814558, 13.78],
  // Tanjong Pagar Road
  [172814081, 9.39], [172814082, 9.42], [172814083, 9.20], [172814582, 12.52],
  [172814586, 11.97], [172814594, 12.86], [172814595, 9.57], [172814596, 9.44],
  [172815278, 16.57], [172815280, 16.65], [172815284, 16.85],
  // Tras Street
  [172815273, 15.86], [172892287, 12.42], [172892310, 13.33],
])

// Taller rear wings with a single OneMap height point set back beyond the street block.
export const rearRoofChecks = new Map<number, number>([
  // Tras Street
  [172815292, 16.75], [172815302, 16.25],
])
