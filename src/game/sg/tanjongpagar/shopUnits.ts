import { joinShopUnits, type ShopUnit } from '../shopSigns'
import { HEROES } from './layout'

export const shopUnits: ShopUnit[] = HEROES.map(f => ({
  key: String(f.b.id), poly: f.b.poly, a: f.o,
  b: [f.o[0] + f.ux[0] * f.width, f.o[1] + f.ux[1] * f.width],
}))
export const occupants = joinShopUnits('tanjongpagar', shopUnits)
