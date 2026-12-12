import type { OsmBuilding, Pt } from '../osm'
import { R } from './palette'
import { RAFFLES_OSM } from './osm.generated'
import { rafflesCore } from '../../../../shared/net/boatQuay'

// Paths and the park apron overlap the carriageway in plan at Battery Road.
export const pavingY = { path: 0.025, park: 0.035, asphalt: 0.05, stripe: 0.065 }
const rect = rafflesCore
export const nearWindow = (x: number, z: number, pad = 0) =>
  x >= rect.minX - pad && x <= rect.maxX + pad && z >= rect.minZ - pad && z <= rect.maxZ + pad

// Market & Malacca: July 2023 KartaView frames 1877562681, 1877793881 and 1877791241.
// Battery & Chulia: 1880689961 and 1877791497. Material families are observed;
// individual mullion spacing and doorway locations are approximate.
const stoneLobbies = new Set([939684168, 743564832, 47345002, 739513983, 106193385])
const retailPodiums = new Set([171999297, 171999314, 1566589604, 1566589605])
const marketTowers = new Set([171999341, 182819162, 407705505, 407705559, 852006883])
export function frontage(b: OsmBuilding) {
  if (b.minHeight > 0 || !b.poly.some(([x, z]) => nearWindow(x, z, 28))) return
  if (retailPodiums.has(b.id)) return { bay: 4.4, height: 4.3, fascia: R.RED_GRANITE, canopy: 1.6 }
  if (marketTowers.has(b.id)) return { bay: 5.4, height: 5.2, fascia: R.DARK_GLASS, canopy: 1.25 }
  if (stoneLobbies.has(b.id)) return { bay: 6.2, height: 5.6, fascia: R.UOB_STONE, canopy: 0.8 }
  return { bay: 5, height: 4, fascia: R.ALUMINIUM, canopy: 0.55 }
}

export const kerbRuns = RAFFLES_OSM.roads
  .filter((r) => r.name && ['residential', 'tertiary', 'secondary', 'primary'].includes(r.kind))
  .flatMap((road) =>
    road.pts.slice(1).flatMap(([bx, bz], i) => {
      const [ax, az] = road.pts[i]
      if (
        Math.min(ax, bx) > rect.maxX + 8 ||
        Math.max(ax, bx) < rect.minX - 8 ||
        Math.min(az, bz) > rect.maxZ + 8 ||
        Math.max(az, bz) < rect.minZ - 8
      )
        return []
      const length = Math.hypot(bx - ax, bz - az)
      if (!length) return []
      return [{ road, i, ax, az, bx, bz, ux: (bx - ax) / length, uz: (bz - az) / length, length, r: road.width / 2, name: road.name }]
    }),
  )
export type KerbRun = (typeof kerbRuns)[number]
export function roadOffset(run: KerbRun, x: number, z: number) {
  const t = Math.max(0, Math.min(run.length, (x - run.ax) * run.ux + (z - run.az) * run.uz))
  return Math.hypot(x - run.ax - t * run.ux, z - run.az - t * run.uz) - run.r
}
export function kerbPoint(run: KerbRun, t: number, offset: number): Pt {
  return [run.ax + run.ux * t + run.uz * offset, run.az + run.uz * t - run.ux * offset]
}

// Pocket planting and signals seen along Market Street. Keep the grove on the
// kerb side, leaving the sheltered building-side footway clear.
export const streetTrees: Pt[] = [
  [-137, 47],
  [-134, 29],
  [-134, -24],
  [-131, -46],
  [-117.1, -46],
  [-120, -13],
  [-122, 19],
  [-19.8, -86],
  [-38, -84],
  [-59, -87],
  [-81, -88],
  [-83, 65],
  [-70, 66],
  [-33, 70],
  [-10, -68],
  [-135, 55],
  [-135, 38],
  [-134, 19],
  [-133, 5],
  [-133, -14],
  [-132, -36],
  [-131, -54],
  [-28, -83],
  [-48, -86],
  [-68, -89],
  [-91, -89],
  [-115.8, -70],
  [-116.5, -57],
  [-118, -34],
  [-119.1, -21],
  [-120.4, -4],
  [-121.4, 10],
  [-122.6, 28],
  [-123, 39],
  [-112, 62],
  [-96, 64],
  [-57, 68],
  [-43, 70],
  [-30, -70],
  [8, -68],
  // The planted kerb across Chulia in KartaView frame 1877791497.
  [-128, -95],
  [-113, -92.5],
  [-100, -90.5],
]
export const streetSignals: Pt[] = [
  [-115, -82],
  [-115, -92],
  [-125, 45],
]

// Kerbside standards following the approaches in frames 1877589465, 1877791241,
// 1877791497 and 1880689961. Spacing and outreach are photographic estimates.
export const streetLamps: Pt[] = [
  [-116.8, -62],
  [-119.5, -26],
  [-122.1, 12],
  [-124, 42],
  [-98, 64],
  [-62, 68],
  [-36, 70],
  [-90.61, -88.03],
  [-53.70, -83.33],
  [-21.0, -79.2],
]
