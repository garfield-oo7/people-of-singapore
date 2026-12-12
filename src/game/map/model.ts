// The city map's geometry and rules as plain functions: what area it covers, how it zooms and pans,
// which places get a label, and where the minimap's markers go. No DOM, no stores: tested in model.test.ts.
// (Relative imports only, so vitest runs it without a config.)
import type { MapPlace, PlaceKind, TravelTarget } from '../travel/target'
import type { WalkRect } from '../../../shared/net/config'

/** An axis-aligned area in local metres. */
export type Box = { x0: number; x1: number; z0: number; z1: number }
/** What the map shows: the world point at the centre of the stage and the zoom in CSS px per metre. */
export type View = { cx: number; cz: number; s: number }
export type Size = { w: number; h: number }
export type Limits = { min: number; max: number; box: Box }

/** A marker on the map: a named place, or the portal. */
export type Pin = {
  id: string
  label: string
  kind: PlaceKind | 'portal'
  x: number
  z: number
  rank: number
  /** Whether this place has an approach on the district’s public streets. */
  walkable: boolean
  place: MapPlace | null
}

/** Ground shown round the walkable window, m. */
export const PAD = 24
/** How far past the walkable window places can stretch the map, m: the OSM snapshot is about a kilometre across. */
export const REACH = 160
/** Closest zoom, CSS px per metre. */
export const MAX_ZOOM = 9
/** The zoom the map opens at, on you, before it pulls out to the whole district. */
export const LANDING_ZOOM = 7
/** YOU never centres further out than this. */
export const YOU_ZOOM = 4.5

/** The same test as shared/net/config.ts inWalk, on a window passed in (so the map draws whatever WALK_RECT says). */
export const inRect = (w: WalkRect, x: number, z: number) => x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ

const grow = (w: WalkRect, d: number): Box => ({ x0: w.minX - d, x1: w.maxX + d, z0: w.minZ - d, z1: w.maxZ + d })

/** What the map draws: the walkable window plus REACH. Nothing outside it is drawn or listed. */
export const reachBox = (walk: WalkRect, metres = REACH): Box => grow(walk, metres)

export const inBox = (b: Box, x: number, z: number) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1

/** The district's places and its portal as pins, the portal first. Places past the reach are dropped. */
export function pinsOf(places: readonly MapPlace[], portal: { x: number; z: number }, walk: WalkRect, canWalk: (place: MapPlace) => boolean, reach = reachBox(walk)): Pin[] {
  const pins: Pin[] = [{ id: 'portal', label: 'PORTAL', kind: 'portal', x: portal.x, z: portal.z, rank: Infinity, walkable: true, place: null }]
  for (const p of places) {
    if (!inBox(reach, p.x, p.z)) continue
    pins.push({ id: p.id, label: p.name, kind: p.kind, x: p.x, z: p.z, rank: p.rank, walkable: canWalk(p), place: p })
  }
  return pins
}

/** The opening frame includes the walkable area and the featured district landmarks. */
export function allBox(walk: WalkRect, pins: readonly Pin[]): Box {
  return regionBox(walk, pins.filter(pin => pin.place?.featured))
}

/** How far the map pans and zooms out: the walkable window plus PAD, grown to take in every pin. */
export function regionBox(walk: WalkRect, pins: readonly Pin[]): Box {
  const b = grow(walk, PAD)
  for (const p of pins) {
    b.x0 = Math.min(b.x0, p.x - 12)
    b.x1 = Math.max(b.x1, p.x + 12)
    b.z0 = Math.min(b.z0, p.z - 12)
    b.z1 = Math.max(b.z1, p.z + 12)
  }
  return b
}

/** The view that shows the whole box, with a little margin. */
export function fitView(box: Box, size: Size): View {
  const s = 0.94 * Math.min(size.w / (box.x1 - box.x0), size.h / (box.z1 - box.z0))
  return { cx: (box.x0 + box.x1) / 2, cz: (box.z0 + box.z1) / 2, s }
}

/** Zoom out a little past the box, in as far as MAX_ZOOM; pan only as far as the box's edge. */
export function limitsFor(box: Box, size: Size): Limits {
  const fit = fitView(box, size).s
  return { min: 0.85 * fit, max: Math.max(MAX_ZOOM, fit * 1.5), box }
}

export function clampView(v: View, l: Limits): View {
  return {
    s: Math.min(l.max, Math.max(l.min, v.s)),
    cx: Math.min(l.box.x1, Math.max(l.box.x0, v.cx)),
    cz: Math.min(l.box.z1, Math.max(l.box.z0, v.cz)),
  }
}

export const toScreen = (v: View, size: Size, x: number, z: number): [number, number] => [(x - v.cx) * v.s + size.w / 2, (z - v.cz) * v.s + size.h / 2]
export const toWorld = (v: View, size: Size, px: number, py: number): [number, number] => [(px - size.w / 2) / v.s + v.cx, (py - size.h / 2) / v.s + v.cz]

/** Zoom by k about a point on the stage: the world under that point stays under it (wheel, pinch). */
export function zoomAt(v: View, k: number, px: number, py: number, size: Size, l: Limits): View {
  const [wx, wz] = toWorld(v, size, px, py)
  const s = Math.min(l.max, Math.max(l.min, v.s * k))
  return clampView({ s, cx: wx - (px - size.w / 2) / s, cz: wz - (py - size.h / 2) / s }, l)
}

/** Drag the map by (dx, dy) CSS px. */
export const panBy = (v: View, dx: number, dy: number, l: Limits): View => clampView({ s: v.s, cx: v.cx - dx / v.s, cz: v.cz - dy / v.s }, l)

/** Between two views at t in 0..1: centre eased linearly, zoom on a log scale so it feels even. */
export function lerpView(a: View, b: View, t: number): View {
  return { cx: a.cx + (b.cx - a.cx) * t, cz: a.cz + (b.cz - a.cz) * t, s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * t) }
}

/** Ease in and out over 0..1; outside that range it holds the end it passed. */
export const easeInOut = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

// --- labels ---------------------------------------------------------------

export type Side = 'up' | 'down' | 'right' | 'left'
export type PinLayout = {
  pin: Pin
  sx: number
  sy: number
  /** Where its name goes, or null: a bare dot (its name would overlap one already placed, or its rank is too low for this zoom). */
  side: Side | null
  /** How far an up/down name slides sideways to stay on the stage, px. */
  dx: number
}

/** A dot has an 18px square hit area. Where buttons overlap, select the
 * closest dot. Keep the painted button on an exact tie. */
export function pinAtPointer(layout: readonly PinLayout[], hit: PinLayout, x: number, y: number): Pin {
  let best = hit
  let nearest = Math.hypot(hit.sx - x, hit.sy - y)
  for (const item of layout) {
    const dx = item.sx - x
    const dy = item.sy - y
    if (Math.abs(dx) > 9 || Math.abs(dy) > 9) continue
    const distance = Math.hypot(dx, dy)
    if (distance < nearest) {
      best = item
      nearest = distance
    }
  }
  return best.pin
}

/** Chinese, Japanese and Korean glyphs: about a full em wide. */
const WIDE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/
/** A name pill's width: Barlow Condensed 700 caps at 12 px with 0.06em tracking, a wide glyph 13 px, plus padding. */
export const labelWidth = (label: string) => [...label].reduce((w, ch) => w + (WIDE.test(ch) ? 13 : 7.2), 16)
export const LABEL_H = 22
const GAP = 8
const PORTAL_GAP = 14 // leaves room for the player arrow at spawn

/** How far in the view is, 0 (zoomed right out) to 1 (right in), on a log scale. */
const zoomT = (v: View, l: Limits) => (l.max > l.min ? Math.min(1, Math.max(0, Math.log(v.s / l.min) / Math.log(l.max / l.min))) : 1)

/**
 * The lowest rank shown at this zoom. Ranks have no fixed scale, so it's a quantile of the district's own
 * ranks: `q` is the share left out when zoomed right out, and fewer are left out as you zoom in.
 */
export function rankFloor(ranks: readonly number[], v: View, l: Limits, q0: number): number {
  if (!ranks.length) return -Infinity
  const q = q0 * (1 - zoomT(v, l)) ** 1.5
  if (q <= 0) return -Infinity
  const sorted = [...ranks].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
}

export type Rect = [x0: number, y0: number, x1: number, y1: number]
const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

/** Rectangle of a name on the given side of its dot. Exported for the tests. */
export function labelRect(side: Side, sx: number, sy: number, width: number, size: Size, kind?: Pin['kind']): { r: Rect; dx: number } {
  const gap = kind === 'portal' ? PORTAL_GAP : GAP
  const left = Math.min(Math.max(sx - width / 2, 6), size.w - width - 6)
  const dx = left - (sx - width / 2)
  if (side === 'up') return { r: [left, sy - gap - LABEL_H, left + width, sy - gap], dx }
  if (side === 'down') return { r: [left, sy + gap, left + width, sy + gap + LABEL_H], dx }
  if (side === 'right') return { r: [sx + 12, sy - LABEL_H / 2, sx + 12 + width, sy + LABEL_H / 2], dx: 0 }
  return { r: [sx - 12 - width, sy - LABEL_H / 2, sx - 12, sy + LABEL_H / 2], dx: 0 }
}

const SIDES: Side[] = ['up', 'down', 'right', 'left']

/** Half-size of the square round a dot that names keep clear of, px. */
const DOT = 7

/** Zoomed right out, the lowest-ranked share of places has no dot, and a larger share has no name. */
export const DOT_HIDE = 0.5
export const NAME_HIDE = 0.6

/**
 * Lay out the pins on screen. Off-stage pins and those below the dot floor are left out; the rest get a dot.
 * Names go in rank order (the portal first). Of the sides that clear other names and equal- or higher-ranked
 * dots, choose the one that covers the fewest lower-ranked dots. `keepOut` includes the zoom buttons,
 * the credit and the player's arrow.
 */
export function layoutPins(pins: readonly Pin[], v: View, size: Size, l: Limits, keepOut: readonly Rect[] = []): PinLayout[] {
  const ranks = pins.filter((p) => p.kind !== 'portal').map((p) => p.rank)
  const dotFloor = rankFloor(ranks, v, l, DOT_HIDE)
  const floor = rankFloor(ranks, v, l, NAME_HIDE)
  const placed: Rect[] = [...keepOut]
  const out: PinLayout[] = []
  const onStage = [...pins]
    .sort((a, b) => b.rank - a.rank)
    .filter((pin) => pin.rank >= dotFloor)
    .map((pin) => ({ pin, at: toScreen(v, size, pin.x, pin.z) }))
    .filter(({ at: [sx, sy] }) => sx >= -20 && sx <= size.w + 20 && sy >= -20 && sy <= size.h + 40)
  const dots = onStage.map(({ at: [sx, sy] }): Rect => [sx - DOT, sy - DOT, sx + DOT, sy + DOT])
  onStage.forEach(({ pin, at: [sx, sy] }, me) => {
    let side: Side | null = null
    let dx = 0
    if (pin.rank >= floor) {
      const w = labelWidth(pin.label)
      let best: Rect | undefined
      let fewestCovered = Infinity
      for (const s of SIDES) {
        const { r, dx: d } = labelRect(s, sx, sy, w, size, pin.kind)
        if (r[0] < 2 || r[1] < 2 || r[2] > size.w - 2 || r[3] > size.h - 2) continue
        if (placed.some((p) => overlaps(p, r))) continue
        let covered = 0
        for (const [i, dot] of dots.entries()) {
          if (i === me || !overlaps(dot, r)) continue
          if (onStage[i].pin.rank >= pin.rank) {
            covered = Infinity
            break
          }
          covered++
        }
        if (covered >= fewestCovered) continue
        best = r
        fewestCovered = covered
        side = s
        dx = d
        if (covered === 0) break
      }
      if (best) placed.push(best)
    }
    out.push({ pin, sx, sy, side, dx })
  })
  return out
}

// --- selection --------------------------------------------------------------

/** Where WALK TO goes for a pin, or null when you can't walk there (outside the walkable window). */
export function targetOf(pin: Pin): TravelTarget | null {
  if (pin.kind === 'portal') return { kind: 'portal' }
  if (!pin.walkable || !pin.place) return null
  return { kind: 'place', place: pin.place }
}

// --- minimap --------------------------------------------------------------

// The minimap turns with your view so straight ahead is up: camera forward is (-sin yaw, -cos yaw) in local
// metres, and a canvas rotate(yaw) sends it to (0, -1).

/** Where north points on the turned minimap, as a unit vector in screen space (y down). `rotation`: the district's OsmDistrict.rotation. */
export function northOnMinimap(yaw: number, rotation: number): [number, number] {
  // local north is (-sin r, -cos r) (scripts/osm/build.ts turns world (x, z) by r); then rotate by yaw
  return [Math.sin(yaw - rotation), -Math.cos(yaw - rotation)]
}

/** A local offset (dx, dz) metres from you, on the turned minimap in px from its centre. */
export function onMinimap(dx: number, dz: number, yaw: number, scale: number): [number, number] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [(dx * c - dz * s) * scale, (dx * s + dz * c) * scale]
}

/** A point clamped onto a square of half-size `half` round the origin, and whether it had to move (the edge arrow). */
export function toEdge(px: number, py: number, half: number): { x: number; y: number; clamped: boolean } {
  if (Math.abs(px) <= half && Math.abs(py) <= half) return { x: px, y: py, clamped: false }
  const k = Math.min(half / Math.abs(px || 1e-6), half / Math.abs(py || 1e-6))
  return { x: px * k, y: py * k, clamped: true }
}
