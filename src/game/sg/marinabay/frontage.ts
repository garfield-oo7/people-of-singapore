import type { Geo } from '../build'
import { cap, walls } from '../build'
import type { OsmBuilding } from '../osm'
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
    level(plain.color(MB.crossrail), u - 0.026, u + 0.026, glassDepth, projection, soffit - 0.018, false)
  }

  vertical(plain.color(MB.plinthEdge), 0, run, 2.84, soffit, glassDepth)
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
    vertical(plain.color(i % 2 ? MB.paneA : MB.kioskGlass), start, stop, floor, 2.84, glassDepth)
    const panels = Math.max(3, Math.round(w / 1.65))
    for (let j = 0; j <= panels; j++) {
      const u = start + (w * j) / panels
      vertical(plain.color(MB.mullion), u - 0.027, u + 0.027, floor, 2.84, glassDepth + 0.013)
    }
    vertical(plain.color(MB.mullion), start, stop, 2.19, 2.24, glassDepth + 0.013)
    vertical(plain.color(MB.plinthRiser), start, stop, floor, floor + 0.11, glassDepth + 0.014)
    const door = start + w / panels
    vertical(plain.color(MB.handrail), door + 0.09, door + 0.12, floor + 0.93, floor + 1.22, glassDepth + 0.019)
    const pierStart = Math.max(0, start - 0.36)
    end(plain.color(MB.riser), start, 0, soffit, glassDepth, -0.25, 1)
    end(plain, pierStart, 0, soffit, glassDepth, -0.25, -1)
    vertical(plain, pierStart, start, 0, soffit, -0.25)
    vertical(glow.color(MB.roomD), start + 0.18, stop - 0.18, 2.68, 2.76, glassDepth + 0.012)
  }
  vertical(plain.color(MB.riser), run - 0.18, run, 0, soffit, glassDepth)
}

function esplanadeShops(plain: Geo, glow: Geo, edge: Edge) {
  const { vertical, level, end } = face(edge)
  const { length } = edge
  const recess = -ESPLANADE_RECESS
  vertical(plain.color(MB.kioskGlass), 0, length, 0.12, 2.83, recess)
  vertical(plain.color(MB.plinthRiser), 0, length, 2.8, 3.7, recess)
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
    vertical(plain.color(MB.mullion), u - 0.035, u + 0.035, 0.12, 2.8, recess + 0.015)
  }
  vertical(glow.color(MB.roomD), 0.12, length - 0.12, 2.57, 2.77, recess + 0.012)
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
    const at = (t: number, y: number): V => [a[0] + dx * t, y, a[1] + dz * t]
    for (let k = 0; k < panels; k++) {
      const u = k / panels, v = (k + 1) / panels, mid = (u + v) / 2
      const width = 0.26 / len
      for (const bottom of [u, v]) {
        plain.color(MB.trim).quad(at(bottom - width, 0.66), at(bottom + width, 0.66), at(mid + width, 9.35), at(mid - width, 9.35), normal)
      }
    }
  }
}
