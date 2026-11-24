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
export const DECK_DEPTH = 0.26
const CLEARANCE = 2.3
const rampStation = (height: number) => 12 - 24 * (height - ROAD_Y) / (4 - ROAD_Y)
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

/** Cross-sections use the same width, offset and heights as the asphalt ribbon. */
export function driveDeckSections(pts: readonly Pt[], width: number) {
  return roadGradePoints(pts).flatMap((a, i, points) => {
    const b = points[i + 1]
    if (!b) return []
    const dx = b[0] - a[0], dz = b[1] - a[1]
    const length = Math.hypot(dx, dz)
    if (length < 0.001 || Math.max(driveHeight(a[1]), driveHeight(b[1])) <= DECK_DEPTH) return []
    const cuts = [0, ...[DECK_DEPTH, CLEARANCE + DECK_DEPTH].map((y) => (rampStation(y) - a[1]) / dz)
      .filter((t) => t > 0 && t < 1).sort((x, y) => x - y), 1]
    const edge = (t: number, side: number): Pt => [
      a[0] + t * dx + side * dz / length * width / 2,
      a[1] + t * dz - side * dx / length * width / 2,
    ]
    return cuts.slice(1).flatMap((end, j) => {
      const start = cuts[j]
      const ya = driveHeight(a[1] + start * dz), yb = driveHeight(a[1] + end * dz)
      if (Math.max(ya, yb) <= DECK_DEPTH + 1e-6) return []
      const ring: [Pt, Pt, Pt, Pt] = [edge(start, -1), edge(end, -1), edge(end, 1), edge(start, 1)]
      return [{ ring, heights: [ya, yb, yb, ya], solid: (ya + yb) / 2 < CLEARANCE + DECK_DEPTH }]
    })
  })
}
