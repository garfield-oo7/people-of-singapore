import { clipRing, splitRing } from '../build'
import type { Pt } from '../osm'

// The Sands venue roofs behind the waterfront arcade, north to south: theatres, casino, Expo. Each venue is a run
// of mapped roof strips whose OSM heights step up to a high point and down again; the model keeps that order of
// steps and widens it into a crown. Each strip's own section rises gently from the water side and rolls over
// inland. Arup Journal 1/2012 pp. 32–33; March 2026 One Fullerton (c-_VpFUvWMKK3CU1aDXFXA, 110° and 127°) and
// July 2018 Merlion Park (gXkHd39FTM-MtUUXhRgCkQ, 115°), docs/fidelity/2026-12-02-plan-note-leftovers-references.md.
// Eaves and crowns are estimates in metres above grade.
export const VENUE_ROOFS = [
  { venue: 'theatres', from: 827847295, to: 827847307, eave: 24, crown: 40 },
  { venue: 'casino', from: 827847281, to: 827847294, eave: 25, crown: 42 },
  { venue: 'expo', from: 827847264, to: 827847280, eave: 26, crown: 46 },
] as const

/** The lowest strip still crests this share of the way from eave to crown. */
const FLOOR = 0.25
/** Each plate climbs from its water end over this share of its length, stays almost level, then rolls over inland. */
const RISE = 0.24
const FALL = 0.2
/** Where along a strip, from its water end, the section peaks. */
const PEAK = 0.6
const SLICES = 2

export type VenueStrip = { id: number; height: number; poly: readonly Pt[] }
export type CrestRoof = {
  /** The strip outline with a vertex wherever a slice crosses it, so the walls meet the roof. */
  ring: Pt[]
  /** Roof pieces between slices. */
  pieces: Pt[][]
  y: (p: Pt) => number
  eave: number
}

const venueOf = (id: number) => VENUE_ROOFS.find((v) => id >= v.from && id <= v.to)

/** The crest for one mapped strip, or null when the strip is not part of a venue roof. */
export function crestRoof(strip: VenueStrip, strips: readonly VenueStrip[]): CrestRoof | null {
  const venue = venueOf(strip.id)
  if (!venue) return null
  const heights = strips.filter((s) => venueOf(s.id) === venue).map((s) => s.height)
  const low = Math.min(...heights),
    high = Math.max(...heights)
  const step = high > low ? (strip.height - low) / (high - low) : 1
  const top = venue.eave + (venue.crown - venue.eave) * (FLOOR + (1 - FLOOR) * step)

  // The strip's long axis, pointing east (inland, away from the bay).
  const n = strip.poly.length
  const mx = strip.poly.reduce((s, p) => s + p[0], 0) / n,
    mz = strip.poly.reduce((s, p) => s + p[1], 0) / n
  let sxx = 0,
    sxz = 0,
    szz = 0
  for (const [x, z] of strip.poly) (sxx += (x - mx) ** 2), (sxz += (x - mx) * (z - mz)), (szz += (z - mz) ** 2)
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz)
  const sign = Math.cos(angle) >= 0 ? 1 : -1
  const ax = Math.cos(angle) * sign,
    az = Math.sin(angle) * sign
  const along = (p: Pt) => (p[0] - mx) * ax + (p[1] - mz) * az
  const lo = Math.min(...strip.poly.map(along)),
    hi = Math.max(...strip.poly.map(along))
  const s = (p: Pt) => (along(p) - lo) / (hi - lo)
  const ease = (t: number) => t * t * (3 - 2 * t)
  const rise = (t: number) =>
    ease(Math.min(1, t / RISE)) * ease(Math.min(1, (1 - t) / FALL)) * (0.94 + 0.06 * Math.sin((Math.PI / 2) * Math.min(t / PEAK, (1 - t) / (1 - PEAK))))
  const y = (p: Pt) => venue.eave + (top - venue.eave) * rise(Math.min(1, Math.max(0, s(p))))

  const cuts = [...Array.from({ length: SLICES - 1 }, (_, k) => (k + 1) / SLICES), RISE / 2, RISE, PEAK, 1 - FALL, 1 - FALL / 2].sort((a, b) => a - b)
  let ring = [...strip.poly]
  for (const c of cuts) ring = splitRing(ring, (p) => s(p) - c)
  const bounds = [0, ...cuts, 1]
  const pieces: Pt[][] = []
  for (let k = 1; k < bounds.length; k++) {
    // Clip the mapped outline at the exact bounds: clipping the split ring with slack would add slivers.
    const piece = clipRing(clipRing(strip.poly, (p) => s(p) - bounds[k - 1]), (p) => bounds[k] - s(p))
    if (piece.length >= 3) pieces.push(piece)
  }
  return { ring, pieces, y, eave: venue.eave }
}
