import { C } from '@/lib/palette'
import { SG } from '../palette'

// KartaView 1887779193 (21 July 2023), counted from the four-storey facade at 120.
// Craig corner uses KartaView 1880927993 (20 July 2023).
export const westFinishes = new Map<number, readonly [string, string]>([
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
  [85, C.WOOD],
  [87, C.WALL_POWDER],
  [89, SG.SIGN_NAVY],
  [91, C.GLASS],
])
export const MODERNIST = 172814097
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
export const upperBridges = new Set([325829315, 325829316, 325836605, 325836606, 325836607, 325836608, 325836610])

// OneMap 3D measuredheight, checked 24 Nov 2026. Keep OSM footprint rings.
// The Orchid ground part ends where its mapped tower part begins.
export const MODERNIST_HEIGHT = 19.57
export const towerHeights = new Map<number, number>([
  [171979324, 83.85],
  [171979328, 83.73],
  [463865740, 81.44],
  [463865741, 6.4],
])
