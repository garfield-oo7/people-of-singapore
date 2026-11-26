import { ringArea } from '../field'
import { joinShopUnits, type ShopUnit } from '../shopSigns'
import snapshot from '../../../../scripts/osm/data/raffles.places.json'
import type { Pt } from '../osm'
import { buildings, pavilionIds } from './layout'
import { chuliaPodium, westPodium } from './overrides'
import { frontage, nearWindow } from './streets'

export type ShopBay = ShopUnit & { height: number; yaw: number }
// Same clockwise edges and bay divisions as addFrontage. The bespoke portico,
// east mall elevation and MRT pavilions have no ordinary street bays.
export const shopUnits: ShopBay[] = buildings.flatMap(building => {
  const f = frontage(building)
  if (!f || pavilionIds.includes(building.id) || [1157548671, chuliaPodium.id].includes(building.id)) return []
  const ring = ringArea(building.poly) < 0 ? building.poly : [...building.poly].reverse()
  return ring.flatMap(([x, z], edge) => {
    const [ex, ez] = ring[(edge + 1) % ring.length]
    const dx = ex - x, dz = ez - z, len = Math.hypot(dx, dz)
    if (len < 3 || (building.id === 407705492 && Math.abs(dz) > westPodium.minFrontage && Math.min(x, ex) >= westPodium.parkSideX)) return []
    const count = Math.max(1, Math.round(len / f.bay))
    const at = (i: number): Pt => [x + dx * i / count, z + dz * i / count]
    return Array.from({ length: count }, (_, i) => ({
      key: [building.id, edge, i].join('/'), poly: building.poly, a: at(i), b: at(i + 1),
      height: f.height, yaw: Math.atan2(-dz, dx),
    })).filter((_, i) => nearWindow(...at(i + 0.5), 28))
  })
})
export const occupants = joinShopUnits('raffles', shopUnits, snapshot)
