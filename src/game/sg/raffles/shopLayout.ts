import { ringArea } from '../field'
import type { ShopUnit } from '../shopSigns'
import type { Pt } from '../osm'
import { buildings, pavilionIds } from './layout'
import { arcadeEntrance, chuliaPodium, isArcadeFront, westPodium } from './overrides'
import { frontage, nearWindow } from './streets'

export type ShopBay = ShopUnit & { height: number; yaw: number }
// Same clockwise edges and bay divisions as addFrontage. The bespoke portico,
// east mall elevation and MRT pavilions have no ordinary street bays.
export const shopUnits: ShopBay[] = buildings.flatMap(building => {
  if (building.id === 126012559 || building.id === 126012585) {
    const index = building.id === 126012559 ? 0 : 2
    const left = building.poly[index],
      right = building.poly[index + 1]
    const dx = right[0] - left[0],
      dz = right[1] - left[1]
    const middle: Pt = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2]
    const length = Math.hypot(dx, dz)
    const at = (t: number): Pt => [middle[0] + (t * dx + 1.46 * dz) / length, middle[1] + (t * dz - 1.46 * dx) / length]
    return [{ key: String(building.id), poly: building.poly, a: at(1.4), b: at(-1.4), height: 3.8, yaw: Math.atan2(dz, -dx) }]
  }
  const f = frontage(building)
  if (!f || pavilionIds.includes(building.id) || [1157548671, chuliaPodium.id].includes(building.id)) return []
  const ring = ringArea(building.poly) < 0 ? building.poly : [...building.poly].reverse()
  return ring.flatMap(([x, z], edge) => {
    const [ex, ez] = ring[(edge + 1) % ring.length]
    const dx = ex - x, dz = ez - z, len = Math.hypot(dx, dz)
    if (len < 3 || (building.id === 407705492 && Math.abs(dz) > westPodium.minFrontage && Math.min(x, ex) >= westPodium.parkSideX)) return []
    if (building.id === arcadeEntrance.id && isArcadeFront([x, z], [ex, ez])) return []
    const count = Math.max(1, Math.round(len / f.bay))
    const at = (i: number): Pt => [x + dx * i / count, z + dz * i / count]
    return Array.from({ length: count }, (_, i) => ({
      key: [building.id, edge, i].join('/'), poly: building.poly, a: at(i), b: at(i + 1),
      height: f.height, yaw: Math.atan2(-dz, dx),
    })).filter((_, i) => nearWindow(...at(i + 0.5), 28))
  })
})
