import type { WalkRect } from '../../../shared/net/config'
import type { OsmCrossing, OsmRoad, Pt } from '../sg/osm'

export type Way = {
  id: OsmRoad['id']
  oneway: 'yes' | '-1' | 'no'
  /** Reverse a two-way street. One-ways always follow their OSM tag. */
  reverse?: boolean
  /** Offset metres to the left of travel, as one value or an entry-to-exit taper. */
  offset?: number | readonly [number, number]
  /** World heights at the two ends in the direction of travel, or a road grade by z. */
  elevation?: readonly [number, number] | ((z: number) => number)
}

type Point = { x: number; z: number; y: number }
type Segment = { a: Point; b: Point; start: number; end: number; dx: number; dz: number; yaw: number; turn: number }
type Crossing = { id: number; at: number; x: number; z: number; y: number; dx: number; dz: number; halfWidth: number }
export type Lane = {
  id: string
  segments: readonly Segment[]
  crossings: readonly Crossing[]
  length: number
}

const mix = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
})
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z)

function direction(a: Point, b: Point) {
  const len = distance(a, b)
  return { dx: (b.x - a.x) / len, dz: (b.z - a.z) / len }
}

// Bevel sharp turns with a quadratic arc. Gradual OSM curves keep their shape.
function roundCorners(points: Point[]) {
  return points.flatMap((p, i) => {
    const before = points[i - 1], after = points[i + 1]
    if (!before || !after) return [p]
    const a = direction(before, p), b = direction(p, after)
    if (a.dx * b.dx + a.dz * b.dz > 0.998) return [p]
    const approach = mix(p, before, Math.min(0.45, 3.4 / distance(p, before)))
    const depart = mix(p, after, Math.min(0.45, 3.4 / distance(p, after)))
    return Array.from({ length: 6 }, (_, j) => {
      const t = j / 5
      return mix(mix(approach, p, t), mix(p, depart, t), t)
    })
  })
}

function clip(a: Point, b: Point, rect: WalkRect) {
  let enter = 0, exit = 1
  for (const [origin, delta, min, max] of [
    [a.x, b.x - a.x, rect.minX, rect.maxX],
    [a.z, b.z - a.z, rect.minZ, rect.maxZ],
  ]) {
    if (Math.abs(delta) < 1e-8) {
      if (origin < min || origin > max) return null
      continue
    }
    const t0 = (min - origin) / delta, t1 = (max - origin) / delta
    enter = Math.max(enter, Math.min(t0, t1))
    exit = Math.min(exit, Math.max(t0, t1))
  }
  return exit > enter ? [mix(a, b, enter), mix(a, b, exit)] : null
}

/** Convert projected OSM ways into one directed, distance-indexed lane. */
export function buildLane(id: string, roads: readonly OsmRoad[], ways: readonly Way[], crossings: readonly OsmCrossing[], rect?: WalkRect): Lane {
  const spine: Point[] = []
  const offsets: number[] = []
  const crossingRoads: OsmRoad[] = []
  for (const way of ways) {
    const road = roads.find(({ id }) => id === way.id)
    if (!road || road.kind === 'footway' || road.kind === 'pedestrian') throw new Error(`Invalid road ${way.id} in ${id}`)
    crossingRoads.push(road)
    const pts = way.oneway === '-1' || (way.oneway === 'no' && way.reverse) ? [...road.pts].reverse() : road.pts
    const grade = way.elevation ?? [0, 0]
    const yAt: (z: number, t: number) => number = typeof grade === 'function' ? grade : (_z: number, t: number) => grade[0] + (grade[1] - grade[0]) * t
    const startY = yAt(pts[0][1], 0)
    const offset = way.offset ?? (way.oneway === 'no' ? road.width / 4 : road.lanes > 1 ? road.width / 2 - 1.7 : 0)
    const [startOffset, endOffset] = typeof offset === 'number' ? [offset, offset] : offset
    const last = spine.at(-1)
    if (last && (Math.hypot(last.x - pts[0][0], last.z - pts[0][1]) > 0.05 || Math.abs(last.y - startY) > 0.05)) {
      throw new Error(`Disconnected way ${way.id} in ${id}`)
    }
    const lengths = pts.reduce<number[]>((out, [x, z], i) => {
      out.push(i === 0 ? 0 : out[i - 1] + Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]))
      return out
    }, [])
    if (last) offsets[offsets.length - 1] = (offsets[offsets.length - 1] + startOffset) / 2
    for (let i = last ? 1 : 0; i < pts.length; i++) {
      if (i > 0 && lengths[i] === lengths[i - 1]) continue
      const [x, z] = pts[i]
      const t = lengths[i] / lengths[lengths.length - 1]
      spine.push({ x, z, y: yAt(z, t) })
      offsets.push(startOffset + (endOffset - startOffset) * t)
    }
  }
  const lanePoints = roundCorners(spine.map((p, i) => {
    const from = spine[Math.max(i - 1, 0)], to = spine[Math.min(i + 1, spine.length - 1)]
    const incoming = direction(i === 0 ? p : from, i === 0 ? to : p)
    const outgoing = direction(i === spine.length - 1 ? from : p, i === spine.length - 1 ? p : to)
    const miter = Math.max(0.65, 1 + incoming.dx * outgoing.dx + incoming.dz * outgoing.dz)
    const left = offsets[i] / miter
    return { x: p.x + (incoming.dz + outgoing.dz) * left, y: p.y, z: p.z - (incoming.dx + outgoing.dx) * left }
  }))
  let length = 0
  const spans: Omit<Segment, 'yaw' | 'turn'>[] = []
  for (let i = 1; i < lanePoints.length; i++) {
    const a0 = lanePoints[i - 1], b0 = lanePoints[i]
    const clipped = rect ? clip(a0, b0, rect) : [a0, b0]
    if (!clipped) continue
    const [a, b] = clipped
    const last = spans.at(-1)
    if (last && distance(last.b, a) > 0.01) throw new Error(`Lane ${id} leaves and re-enters its walk window`)
    const size = distance(a, b)
    if (size < 1e-5) continue
    spans.push({ a, b, start: length, end: length + size, ...direction(a, b) })
    length += size
  }
  if (length < 12) throw new Error(`Lane ${id} is too short for traffic`)
  const heading = (a: (typeof spans)[number], b: (typeof spans)[number]) =>
    Math.atan2(a.dx + b.dx, a.dz + b.dz)
  const segments = spans.map((span, i) => {
    const yaw = heading(spans[i - 1] ?? span, span)
    const delta = heading(span, spans[i + 1] ?? span) - yaw
    return { ...span, yaw, turn: Math.atan2(Math.sin(delta), Math.cos(delta)) }
  })
  const lane: Lane = { id, segments, length, crossings: [] }
  return {
    ...lane,
    crossings: crossings.flatMap((c) => {
      // Crossings can be mapped at the kerb. Match the whole carriageway before
      // projecting onto the individual lane for its stop line.
      let best: Crossing | undefined
      let nearest = Infinity
      for (const { pts, width } of crossingRoads) {
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1], [bx, bz] = pts[i]
          const size = Math.hypot(bx - ax, bz - az)
          if (!size) continue
          const dx = (bx - ax) / size, dz = (bz - az) / size
          const along = Math.max(0, Math.min(size, (c.x - ax) * dx + (c.z - az) * dz))
          const x = ax + along * dx, z = az + along * dz
          const gap = Math.hypot(x - c.x, z - c.z)
          if (gap > width / 2 + 1.25 || gap >= nearest) continue
          const { at, y } = projectToLane(lane, { x, z })
          if (at <= 2 || at >= length - 2) continue
          const yaw = lanePose(lane, at).yaw
          const sign = dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0 ? -1 : 1
          nearest = gap
          best = { id: c.id, at, x, z, y, dx: dx * sign, dz: dz * sign, halfWidth: width / 2 }
        }
      }
      return best ? [best] : []
    }),
  }
}

export function projectToLane(lane: Lane, point: { x: number; z: number }) {
  let best = Infinity, at = 0, y = 0
  for (const { a, b, dx, dz, start, end } of lane.segments) {
    const along = Math.max(0, Math.min(end - start, (point.x - a.x) * dx + (point.z - a.z) * dz))
    const d = (point.x - a.x - dx * along) ** 2 + (point.z - a.z - dz * along) ** 2
    if (d >= best) continue
    best = d
    at = start + along
    y = a.y + (b.y - a.y) * along / (end - start)
  }
  return { at, distance: Math.sqrt(best), y }
}

export function segmentPose({ a, b, start, end, yaw, turn }: Segment, at: number) {
  const t = Math.max(0, Math.min(1, (at - start) / (end - start)))
  return {
    ...mix(a, b, t),
    yaw: yaw + turn * t,
    pitch: -Math.atan2(b.y - a.y, end - start),
  }
}

export function lanePose(lane: Lane, at: number) {
  return segmentPose(lane.segments.find(({ end }) => at < end) ?? lane.segments[lane.segments.length - 1], at)
}

export function curbPose(road: OsmRoad, start: Pt, metres: number, offset: number, y: number) {
  const i = road.pts.findIndex(([x, z]) => x === start[0] && z === start[1])
  const end = road.pts[i + 1]
  if (i < 0 || !end || metres < 0 || metres > Math.hypot(end[0] - start[0], end[1] - start[1])) throw new Error(`Invalid parked-car placement on way ${road.id}`)
  const yaw = Math.atan2(end[0] - start[0], end[1] - start[1])
  return {
    x: start[0] + Math.sin(yaw) * metres + Math.cos(yaw) * offset,
    z: start[1] + Math.cos(yaw) * metres - Math.sin(yaw) * offset,
    y,
    yaw,
  }
}
