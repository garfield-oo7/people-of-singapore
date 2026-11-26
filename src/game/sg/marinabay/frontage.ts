import type { Geo } from '../build'
import { cap, clipRing, walls } from '../build'
import type { OsmBuilding, Pt } from '../osm'
import { MB } from './palette'
import type { V } from './sculpt'
import {
  ESPLANADE_RECESS, FULLERTON_RECESS, FULLERTON_TREADS, esplanadeFrontages, fullertonFrontages, isFullertonTerrace, storefronts,
} from './frontageLayout'

export const FULLERTON_FASCIA_Y = 3.31
export const ESPLANADE_FASCIA_Y = 3.22
const FULLERTON_CANOPY_Y = 4.06
const ESPLANADE_CANOPY_Y = 4.08

type Edge = (typeof fullertonFrontages)[number]

function face(edge: Edge) {
  const out: V = [Math.sin(edge.yaw), 0, Math.cos(edge.yaw)]
  const at = (u: number, y: number, d: number): V => {
    const [x, z] = edge.at(u, d)
    return [x, y, z]
  }
  return {
    vertical(g: Geo, u: number, v: number, lo: number, hi: number, d: number) {
      g.quad(at(u, lo, d), at(v, lo, d), at(v, hi, d), at(u, hi, d), out)
    },
    level(g: Geo, u: number, v: number, near: number, far: number, y: number, up = true) {
      g.quad(at(u, y, near), at(v, y, near), at(v, y, far), at(u, y, far), [0, up ? 1 : -1, 0])
    },
    end(g: Geo, u: number, lo: number, hi: number, back: number, front: number, side: number) {
      g.quad(at(u, lo, back), at(u, lo, front), at(u, hi, front), at(u, hi, back), [-out[2] * side, 0, out[0] * side])
    },
  }
}

function oneFullerton(plain: Geo, glow: Geo, edge: Edge) {
  const { vertical, level, end } = face(edge)
  const run = edge.length
  const glassDepth = -FULLERTON_RECESS
  const frameDepth = glassDepth + 0.04
  const glassTop = 2.84
  const projection = edge.side === 4 && edge.building.id === 407926390 ? 1.18 : 2.42
  const soffit = 3.76, crown = FULLERTON_CANOPY_Y
  // Aluminium ribbon canopy above a separate, recessed line of shop glazing.
  vertical(plain.color(MB.mullion), 0, run, soffit, crown, projection)
  vertical(plain.color(MB.riser), 0, run, soffit, crown, 0)
  level(plain.color(MB.helixCool), 0, run, 0, projection, crown)
  level(plain.color(MB.helixCool), 0, run, glassDepth, projection, soffit, false)
  end(plain.color(MB.bridge), 0, soffit, crown, glassDepth, projection, -1)
  end(plain, run, soffit, crown, glassDepth, projection, 1)
  const strips = Math.ceil(run / 1.28)
  for (let i = 1; i < strips; i++) {
    const u = run * i / strips
    level(plain.color(MB.crossrail), u - 0.026, u + 0.026, glassDepth, projection, soffit - 0.04, false)
  }

  vertical(plain.color(MB.plinthEdge), 0, run, glassTop, soffit, glassDepth)
  end(plain.color(MB.riser), 0, 0, soffit, glassDepth, 0, -1)
  end(plain, run, 0, soffit, glassDepth, 0, 1)
  for (const [i, bay] of storefronts(edge, FULLERTON_RECESS).entries()) {
    const { start, end: stop, w } = bay
    const terrace = isFullertonTerrace(bay.key)
    const floor = terrace ? FULLERTON_TREADS.at(-1)!.height : 0.035
    if (terrace) {
      // Three broad treads across the recessed apron, starting inside the footprint.
      for (const [j, { front, back, height }] of FULLERTON_TREADS.entries()) {
        level(plain.color(MB.treadLight), start, stop, back, front, height)
        vertical(plain.color(MB.riser), start, stop, FULLERTON_TREADS[j - 1]?.height ?? 0, height, front)
        end(plain, start, 0, height, back, front, -1)
        end(plain, stop, 0, height, back, front, 1)
      }
    } else {
      level(plain.color(MB.treadDark), start, stop, glassDepth, -0.025, floor)
    }
    const skirtingTop = floor + 0.11
    const lightStart = start + 0.18, lightEnd = stop - 0.18
    vertical(plain.color(i % 2 ? MB.paneA : MB.kioskGlass), start, stop, skirtingTop, 2.68, glassDepth)
    vertical(plain, start, lightStart, 2.68, 2.76, glassDepth)
    vertical(plain, lightEnd, stop, 2.68, 2.76, glassDepth)
    vertical(plain, start, stop, 2.76, glassTop, glassDepth)
    vertical(glow.color(MB.roomD), lightStart, lightEnd, 2.68, 2.76, glassDepth)
    vertical(plain.color(MB.plinthRiser), start, stop, floor, skirtingTop, glassDepth)
    const panels = Math.max(3, Math.round(w / 1.65))
    const railBottom = 2.19, railTop = 2.24
    for (let j = 0; j <= panels; j++) {
      const u = start + (w * j) / panels
      vertical(plain.color(MB.mullion), u - 0.027, u + 0.027, skirtingTop, railBottom, frameDepth)
      vertical(plain, u - 0.027, u + 0.027, railTop, glassTop, frameDepth)
    }
    vertical(plain, start - 0.027, stop + 0.027, railBottom, railTop, frameDepth)
    const door = start + w / panels
    vertical(plain.color(MB.handrail), door + 0.09, door + 0.12, floor + 0.93, floor + 1.22, frameDepth)
    const pierStart = Math.max(0, start - 0.36)
    end(plain.color(MB.riser), start, 0, soffit, glassDepth, -0.25, 1)
    if (i > 0) end(plain, pierStart, 0, soffit, glassDepth, -0.25, -1)
    vertical(plain, pierStart, start, 0, soffit, -0.25)
  }
  vertical(plain.color(MB.riser), run - 0.18, run, 0, glassTop, glassDepth)
}

function esplanadeShops(plain: Geo, glow: Geo, edge: Edge) {
  const { vertical, level, end } = face(edge)
  const { length } = edge
  const recess = -ESPLANADE_RECESS
  const glassTop = 2.8
  vertical(plain.color(MB.kioskGlass), 0, length, 0.12, 2.57, recess)
  vertical(plain, 0, 0.12, 2.57, 2.77, recess)
  vertical(plain, length - 0.12, length, 2.57, 2.77, recess)
  vertical(plain, 0, length, 2.77, glassTop, recess)
  vertical(glow.color(MB.roomD), 0.12, length - 0.12, 2.57, 2.77, recess)
  vertical(plain.color(MB.plinthRiser), 0, length, glassTop, 3.7, recess)
  vertical(plain.color(MB.podium), 0, length, 3.7, ESPLANADE_CANOPY_Y, 0.94)
  vertical(plain.color(MB.trim), 0, length, 3.7, ESPLANADE_CANOPY_Y, 0)
  level(plain.color(MB.trim), 0, length, recess, 0.94, 3.7, false)
  level(plain.color(MB.trim), 0, length, 0, 0.94, ESPLANADE_CANOPY_Y)
  end(plain.color(MB.podium), 0, 3.7, ESPLANADE_CANOPY_Y, recess, 0.94, -1)
  end(plain, length, 3.7, ESPLANADE_CANOPY_Y, recess, 0.94, 1)
  for (const [u, side] of [[0, -1], [length, 1]]) end(plain.color(MB.riser), u, 0, 3.7, recess, 0, side)
  level(plain.color(MB.treadLight), 0, length, recess, 0, 0.12)
  vertical(plain.color(MB.riser), 0, length, 0, 0.12, 0)
  for (let i = 0; i < 3; i++) {
    const u = (length * (i + 1)) / 4
    vertical(plain.color(MB.mullion), u - 0.035, u + 0.035, 0.12, glassTop, recess + 0.065)
  }
}

/** Leave space in the skyline wall for the modelled lower elevation on each selected edge. */
export function streetWalls(plain: Geo, glass: Geo, glow: Geo, building: OsmBuilding) {
  const fullerton = fullertonFrontages.filter(face => face.building === building)
  const esplanade = esplanadeFrontages.filter(face => face.building === building)
  const edges = [...fullerton, ...esplanade]
  const top = () => building.height
  const uv = (u: number, y: number): [number, number] => [u / 108, y / 128]
  walls(glass, building.poly, building.minHeight, top, {
    uv, skip: a => edges.some(edge => building.poly[edge.side] === a),
  })
  for (const edge of edges) {
    const cut = fullerton.includes(edge) ? FULLERTON_CANOPY_Y : ESPLANADE_CANOPY_Y
    const along = building.poly.slice(0, edge.side).reduce((sum, a, i) => {
      const b = building.poly[i + 1]
      return sum + Math.hypot(b[0] - a[0], b[1] - a[1])
    }, 0)
    const a = building.poly[edge.side], b = building.poly[(edge.side + 1) % building.poly.length]
    const out: V = [Math.sin(edge.yaw), 0, Math.cos(edge.yaw)]
    glass.quad([a[0], cut, a[1]], [b[0], cut, b[1]], [b[0], building.height, b[1]], [a[0], building.height, a[1]], out, [
      uv(along, cut), uv(along + edge.length, cut), uv(along + edge.length, building.height), uv(along, building.height),
    ])
    if (fullerton.includes(edge)) oneFullerton(plain, glow, edge)
    else esplanadeShops(plain, glow, edge)
  }
}

export function esplanadePodium(plain: Geo, glow: Geo, building: OsmBuilding, centre: [number, number]) {
  const ring = building.poly.map(([x, z]): [number, number] => [
    x + (centre[0] - x) * 0.015, z + (centre[1] - z) * 0.015,
  ])
  const inset = ring.map(([x, z]): [number, number] => [centre[0] + (x - centre[0]) * 0.94, centre[1] + (z - centre[1]) * 0.94])
  walls(plain.color(MB.podium), ring, 0, () => 0.72)
  walls(plain.color(MB.kioskGlass), inset, 0.62, () => 10.95)
  walls(glow.color(MB.roomE), ring, 8.85, () => 9.12)
  walls(plain.color(MB.trim), ring, 9.35, () => 10.18)
  walls(plain.color(MB.domeReturn), ring, 10.18, () => 12)
  cap(plain, ring, 12)
  // Pale diagonal braces are visible below the dome's continuous podium band.
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz)
    if (len < 3.3) continue
    const panels = Math.ceil(len / 8)
    const normal: V = [dz / len, 0, -dx / len]
    const at = ([t, y]: Pt): V => [
      a[0] + dx * t + normal[0] * 0.1, y, a[1] + dz * t + normal[2] * 0.1,
    ]
    const width = 0.26 / len
    plain.color(MB.trim)
    for (let k = 0; k < panels; k++) {
      const u = k / panels, v = (k + 1) / panels, mid = (u + v) / 2
      for (const [bottom, direction] of [[u, 1], [v, -1]]) {
        // Each half-panel owns its brace up to the shared seams at the apex and foot.
        const strip = clipRing([
          [bottom - width, 0.66], [bottom + width, 0.66], [mid + width, 9.35], [mid - width, 9.35],
        ], ([t]) => (t - bottom) * direction)
        const brace = clipRing(strip, ([t]) => (mid - t) * direction).map(at)
        for (let j = 1; j < brace.length - 1; j++) plain.tri(brace[0], brace[j], brace[j + 1], normal)
      }
    }
  }
}
