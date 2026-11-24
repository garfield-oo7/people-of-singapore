import { joinShopUnits, type ShopUnit } from '../shopSigns'
import type { Pt } from '../osm'
import { MB_OSM } from './osm.generated'

type Bay = ShopUnit & { x: number; z: number; w: number; yaw: number }

// Building way, bay-facing edge and existing glazed shopfront count at One Fullerton.
const elevations = [[407926390, 6, 7], [407926356, 1, 2], [407926374, 5, 1], [407926371, 4, 2]] as const
export const shopUnits: Bay[] = elevations.flatMap(([way, side, count]) => {
  const { poly } = MB_OSM.buildings.find(building => building.id === way)!
  const start = poly[side], end = poly[(side + 1) % poly.length]
  const dx = end[0] - start[0], dz = end[1] - start[1], length = Math.hypot(dx, dz)
  const nx = dz / length, nz = -dx / length
  const w = Math.min(4.8, length / count - 0.4)
  const onEdge = (offset: number): Pt => [start[0] + dx * offset / length, start[1] + dz * offset / length]
  return Array.from({ length: count }, (_, i) => {
    const centre = length * (i + 0.5) / count
    const [x, z] = onEdge(centre)
    return {
      key: [way, side, i].join('/'), poly, a: onEdge(centre - w / 2), b: onEdge(centre + w / 2),
      x: x + nx * 0.24, z: z + nz * 0.24, w, yaw: Math.atan2(nx, nz),
    }
  })
})

export const occupants = joinShopUnits('marinabay', shopUnits)
