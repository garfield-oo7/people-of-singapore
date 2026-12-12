import { resolveOccupants } from '../shopSigns'
import { SHOP_TENANTS } from '../shopTenants.generated'
import { shopUnits } from './shopLayout'

export { shopUnits, type ShopBay } from './shopLayout'

export const occupants = resolveOccupants('raffles', shopUnits, SHOP_TENANTS.raffles)
