import { placesOf } from '../places'
import { resolveOccupants } from '../shopSigns'
import { SHOP_TENANTS } from '../shopTenants.generated'
import { ESPLANADE_MALL, esplanadeShopUnits, frontage, shopUnits } from './frontageLayout'

export { esplanadeShopUnits, shopUnits } from './frontageLayout'
export { shakeShackBay } from '../shopSigns'

const places = placesOf('marinabay')
export const brewerkzName = places.find(place => place.id === 'osm:n9061690317')?.name
export const occupants = resolveOccupants('marinabay', shopUnits, SHOP_TENANTS.marinabay)
export const esplanadeOccupants = resolveOccupants('marinabay', esplanadeShopUnits, SHOP_TENANTS.esplanade)

const esplanadeEntrance = frontage(ESPLANADE_MALL, 44, 1)
export const esplanadeIdentity = {
  name: places.find(place => place.id === 'hand:w' + ESPLANADE_MALL)?.name,
  point: esplanadeEntrance.at(esplanadeEntrance.length / 2, 0.09),
  yaw: esplanadeEntrance.yaw,
}
