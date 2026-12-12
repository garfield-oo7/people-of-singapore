import type { DistrictDef, Pose } from '../../districts/active'
import { BASE, portalColliders, type AABB } from '../../layout'
import type { Seat } from '../../sit/seat'
import { insidePoly } from '../field'
import { STONE_STOOLS, stoolsAround, tableBlock } from '../furniture'
import type { Pt } from '../osm'
import type { Shop } from './shops'

export type Street = { pts: Pt[]; width: number; foot: boolean }
export type Facade = 'peranakan' | 'shop' | 'terrace' | 'flat' | 'stall' | 'block'
export type Plot = ReturnType<typeof plot>
export const east = Math.PI / 2,
  west = -east,
  north = Math.PI,
  south = 0

/** Coordinates are bounds of the entire terrace. Only the façades divide into separate units. */
export function plot(kind: Facade, x0: number, z0: number, x1: number, z1: number, yaw: number, units: number, levels = 2) {
  const poly: Pt[] = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ]
  return { kind, poly, x0, z0, x1, z1, yaw, units, levels }
}

export const streetSign = { width: 2.4, height: 0.46, y: 2.76 }
export const postHeight = (y = streetSign.y) => y + streetSign.height / 2
export const street = (width: number, ...pts: Pt[]): Street => ({ width, pts, foot: false })
export const lane = (width: number, ...pts: Pt[]): Street => ({ width, pts, foot: true })
export const bench = (x: number, z: number, yaw: number): Seat => ({ x, z, yaw, w: 2, h: 0.48 })
export const treesAt = (...pts: Pt[]) => pts.map(([x, z]) => ({ x, z }))
export type DistrictLayout = {
  spawn: Pose
  arrival: Pose
  portal: Pose
  paths: Street[]
  buildings: Plot[]
  trees: DistrictDef['trees']
  benches: Seat[]
  tables?: Pt[]
  columns?: Pt[]
  park?: Pt[]
  crossings: Pt[]
  lamps: Pt[]
  signs: { name: string; x: number; z: number; yaw: number; y?: number }[]
  shops: Shop[]
  landmarks: { key: string; name: string; x: number; z: number }[]
}

export function onStreet(x: number, z: number, road: Street, margin = 0) {
  for (let i = 1; i < road.pts.length; i++) {
    const [a, b] = road.pts[i - 1],
      [c, d] = road.pts[i]
    const u = c - a,
      v = d - b
    const t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v)))
    if ((x - a - t * u) ** 2 + (z - b - t * v) ** 2 <= (road.width / 2 + margin) ** 2) return true
  }
  return false
}

export function neighbourhood(layout: DistrictLayout) {
  const { buildings, paths, spawn, arrival, portal, benches, trees, lamps, signs, landmarks } = layout
  const colliders = portalColliders(portal.x, portal.z, portal.face)
  for (const b of buildings) colliders.push({ min: [b.x0, 0, b.z0], max: [b.x1, b.levels * 3.5 + 1, b.z1] })
  function obstacle(x: number, z: number, rx: number, rz: number, h: number) {
    const box: AABB = { min: [x - rx, 0, z - rz], max: [x + rx, h, z + rz] }
    colliders.push(box)
  }
  for (const { x, z } of trees) obstacle(x, z, 0.24, 0.24, 4)
  for (const [x, z] of lamps) obstacle(x, z, 0.13, 0.13, 8.6)
  for (const { x, z, y } of signs) obstacle(x, z, 0.07, 0.07, postHeight(y))
  for (const { x, z, w, yaw } of benches) {
    const across = Math.abs(Math.sin(yaw)) > 0.5
    obstacle(x, z, across ? 0.29 : w / 2, across ? w / 2 : 0.29, 1)
  }
  const seats = [...benches]
  for (const [x, z] of layout.columns ?? []) obstacle(x, z, 0.22, 0.22, 9)
  for (const [x, z] of layout.tables ?? []) {
    colliders.push(tableBlock(x, z, 0.62, BASE + 0.8))
    for (const seat of stoolsAround(x, z, STONE_STOOLS)) {
      seats.push(seat)
      obstacle(seat.x, seat.z, 0.19, 0.19, BASE + seat.h)
    }
  }
  const ground = () => BASE
  const surface: DistrictDef['surface'] = (x, z) => {
    for (const path of paths) if (onStreet(x, z, path)) return path.foot ? 'pavers' : 'asphalt'
    return layout.park && insidePoly(x, z, layout.park) ? 'grass' : 'pavers'
  }
  const spots: DistrictDef['spots'] = {}
  for (const { name, key, x, z } of landmarks) spots[key] = { label: name, blurb: `Meet at ${name}`, slots: [[x, z, spawn.face]] }
  return {
    spawn,
    arrival,
    portal,
    colliders,
    seats,
    trees,
    ground,
    surface,
    spots,
    landmarks: landmarks.map(({ x, z, name }) => ({ x, z, r: 13, label: name.toUpperCase() })),
    radio: null,
  }
}
