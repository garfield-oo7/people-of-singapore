import { joinShopUnits, type ShopUnit } from '../shopSigns'
import { placesOf } from '../places'
import snapshot from '../../../../scripts/osm/data/tanjongpagar.places.json'
import { HEROES } from './layout'

export const shopUnits: ShopUnit[] = HEROES.map(f => ({
  key: String(f.b.id), poly: f.b.poly, a: f.o,
  b: [f.o[0] + f.ux[0] * f.width, f.o[1] + f.ux[1] * f.width],
}))
export const occupants = joinShopUnits('tanjongpagar', shopUnits, snapshot)

// Block 6 has a board for the market as a whole. The place and building share an OSM way.
const market = placesOf('tanjongpagar').find(p => p.id === 'osm:w171975666')
export const marketOccupant = market && { place: market, zh: snapshot.elements.find(e => e.type === 'way' && e.id === 171975666)?.tags['name:zh'] }
