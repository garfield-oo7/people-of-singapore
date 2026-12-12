import type { ShopUnit } from '../shopSigns'
import type { OsmBuilding, Pt } from '../osm'
import { MB_OSM } from './osm.generated'

export const starbucksBay = '407926374/5/0'
export const ESPLANADE_MALL = 97582570

type Frontage = {
  building: OsmBuilding
  side: number
  length: number
  yaw: number
  at: (along: number, outward?: number) => Pt
  bayCount: number
}

type Bay = ShopUnit & {
  start: number
  end: number
  x: number
  z: number
  w: number
  yaw: number
}

export function frontage(way: number, side: number, bayCount: number): Frontage {
  const building = MB_OSM.buildings.find(building => building.id === way)!
  const a = building.poly[side], b = building.poly[(side + 1) % building.poly.length]
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length
  return {
    building, side, bayCount, length, yaw: Math.atan2(uz, -ux),
    at: (along, outward = 0) => [a[0] + ux * along + uz * outward, a[1] + uz * along - ux * outward],
  }
}

// The four quay runs and the short turn facing Merlion Park.
export const fullertonFrontages = [
  frontage(407926390, 6, 7), frontage(407926356, 1, 2), frontage(407926374, 5, 1),
  frontage(407926371, 4, 2), frontage(407926390, 4, 2),
]
export const esplanadeFrontages = [frontage(ESPLANADE_MALL, 6, 1), frontage(ESPLANADE_MALL, 29, 1)]

export const FULLERTON_RECESS = 1.45
export const ESPLANADE_RECESS = 0.38

export function storefronts(edge: Frontage, recess: number): Bay[] {
  const pitch = edge.length / edge.bayCount
  return Array.from({ length: edge.bayCount }, (_, i) => {
    const centre = pitch * (i + 0.5)
    const w = pitch - 0.36
    const start = centre - w / 2, end = centre + w / 2
    const [x, z] = edge.at(centre, -recess)
    return {
      key: [edge.building.id, edge.side, i].join('/'),
      poly: edge.building.poly, a: edge.at(start), b: edge.at(end), start, end, x, z, w, yaw: edge.yaw,
    }
  })
}

export const shopUnits = fullertonFrontages.flatMap(edge => storefronts(edge, FULLERTON_RECESS))
export const esplanadeShopUnits = esplanadeFrontages.flatMap(edge => storefronts(edge, ESPLANADE_RECESS))
export const FULLERTON_TREADS = Array.from({ length: 3 }, (_, i) => {
  const front = -0.08 - i * 0.39
  return { front, back: i === 2 ? -FULLERTON_RECESS : front - 0.39, height: (i + 1) * 0.18 }
})
export const isFullertonTerrace = (key: string) => key === '407926390/6/1'
export const fullertonAprons = fullertonFrontages.flatMap(edge => storefronts(edge, FULLERTON_RECESS).map(bay => {
  const strip = (front: number, back: number): Pt[] => [
    edge.at(bay.start, front), edge.at(bay.end, front), edge.at(bay.end, back), edge.at(bay.start, back),
  ]
  return {
    building: edge.building.id,
    ring: strip(0, -FULLERTON_RECESS),
    treads: isFullertonTerrace(bay.key) ? FULLERTON_TREADS.map(({ front, back, height }) => ({ ring: strip(front, back), height })) : [],
  }
}))
