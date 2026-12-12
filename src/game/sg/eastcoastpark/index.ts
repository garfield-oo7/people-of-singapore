import { registerDistrict } from '../../districts/active'
import { arrival, benches, colliders, destinations, isWater, portal, spawn, surface, trees } from './layout'
import { basket } from './raintree'

registerDistrict({
  id: 'eastcoastpark',
  area: 'EAST COAST PARK · AREA C',
  colliders: colliders(),
  seats: [...benches, basket],
  closedToTravel: isWater,
  ground: () => 0.06,
  surface,
  spawn, portal, arrival,
  orbit: [-311, 1.7, 77],
  orbitR: 30,
  landmarks: destinations.map(place => ({
    x: place.x, z: place.z, r: 'kind' in place ? 6 : 26, label: place.name.toUpperCase(),
  })).sort((a, b) => a.r - b.r),
  spots: Object.fromEntries(destinations.map(({ key, name, x, z }) => [key, {
    label: name, blurb: `Meet at ${name}`, slots: [[x, z, 0]],
  }])),
  breaks: [],
  trees,
  radio: null,
})
