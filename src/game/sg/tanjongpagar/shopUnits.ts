import { resolveOccupant, resolveOccupants } from '../shopSigns'
import { SHOP_TENANTS, MARKET_TENANT } from '../shopTenants.generated'
import { shopUnits } from './shopLayout'

export { shopUnits } from './shopLayout'

export const occupants = resolveOccupants('tanjongpagar', shopUnits, SHOP_TENANTS.tanjongpagar)
export const marketOccupant = MARKET_TENANT && resolveOccupant('tanjongpagar', MARKET_TENANT)
