import baySnapshot from '../../../../scripts/osm/data/marinabay.places.json'
import { placesOf } from '../places'
import { groundFloorShop, type Occupant } from '../shopSigns'
import { ESPLANADE_MALL, esplanadeShopUnits, frontage, shopUnits } from './frontageLayout'

export { esplanadeShopUnits, shopUnits } from './frontageLayout'

// The owner directories give the floor and unit. The pin, edge and plan give approximate
// frontage positions. There is no exact door survey for the rendered bays.
// https://www.fullertonhotels.com/the-fullerton-heritage-singapore/dining-shopping
const fullertonPins = new Map([
  ['407926390/6/0', 'osm:n5139616922'], // Palm Beach, #01-08A/09
  ['407926390/6/3', 'osm:n3157711955'], // OverEasy, #01-06
  ['407926390/4/1', 'osm:n9061703417'], // MOS Burger, #01-10
  ['407926356/1/1', 'osm:n6385322085'], // Starbucks, #01-04
  ['407926371/4/0', 'osm:n9061690317'], // Brewerkz, #01-01
])

// See the Level 1 Waterfront and Courtyard plan linked from the Esplanade visitor guide.
// https://www.esplanade.com/visit/visitor-guide/getting-here-and-around
// https://www.esplanade.com/visit/shop-and-dine/directory/harrys
// https://www.cityscoot.com.sg/contactus
const esplanadePins = new Map([
  ['97582570/6/0', 'osm:n7592104047'], // Harry's Esplanade, #01-05/07
  ['97582570/29/0', 'osm:n9103096118'], // City Scoot @ Esplanade, #01-18
])

const places = new Map(placesOf('marinabay').map(place => [place.id, place]))
const tagsById = new Map<string, Record<string, string | undefined>>(
  baySnapshot.elements.map(e => ['osm:' + e.type[0] + e.id, e.tags]),
)

function occupant(id: string | undefined): Occupant | null {
  if (!id) return null
  const place = places.get(id)
  const tags = tagsById.get(id)
  return place && tags && groundFloorShop(tags) ? { place, zh: tags['name:zh'] } : null
}

export const occupants = new Map(shopUnits.map(bay => [bay.key, occupant(fullertonPins.get(bay.key))]))
export const esplanadeOccupants = new Map(esplanadeShopUnits.map(bay => [bay.key, occupant(esplanadePins.get(bay.key))]))
const esplanadeEntrance = frontage(ESPLANADE_MALL, 44, 1)
export const esplanadeIdentity = {
  name: places.get('hand:w' + ESPLANADE_MALL)?.name,
  point: esplanadeEntrance.at(esplanadeEntrance.length / 2, 0.09),
  yaw: esplanadeEntrance.yaw,
}
