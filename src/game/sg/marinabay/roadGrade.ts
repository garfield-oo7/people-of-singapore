import type { Pt } from '../osm'

export const BRIDGE_WAYS = new Set([35037536, 35037538, 763010995, 1313321640])
export const DRIVE_WAYS = new Set([
  ...BRIDGE_WAYS,
  35037537, 173779732, 22919331, 670664313, 479332225, 634751407, 1124074831, 173779730, 528539591,
])

export const PARKING_WAY = 1121759131
export const ACCESS_WAYS = new Set([PARKING_WAY, 1121759129, 1206760202, 1206760203, 1208744551])
export const SIGNAL_CROSSINGS = new Map([[35037537, 2466494350], [528539591, 5136107116]])
export const ROAD_Y = 0.018
/** Fit the road to the existing pedestrian bridge approaches and keep asphalt above land paving. */
export function driveHeight(z: number) {
  return ROAD_Y + (4 - ROAD_Y) * Math.max(0, Math.min(1, (12 - z) / 24))
}

/** The asphalt and the traffic lane both break grade at the same two centre-line stations. */
export function roadGradePoints(pts: readonly Pt[]): Pt[] {
  return pts.flatMap((a, i) => {
    const b = pts[i + 1]
    if (!b) return [a]
    const cuts = [-12, 12].map((z) => (z - a[1]) / (b[1] - a[1]))
      .filter((t) => t > 0 && t < 1).sort((x, y) => x - y)
    return [a, ...cuts.map((t): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])]
  })
}
