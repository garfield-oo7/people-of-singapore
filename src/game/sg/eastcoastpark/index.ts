import { registerDistrict } from '../../districts/active'
import { arrival, colliders, destinations, isWater, portal, spawn, surface, trees } from './layout'

registerDistrict({
  id: 'eastcoastpark',
  area: 'EAST COAST PARK · AREA C',
  colliders: colliders(),
  closedToTravel: isWater,
  ground: () => 0.06,
  surface,
  spawn, portal, arrival,
  orbit: [-311, 1.7, 77],
  orbitR: 30,
  landmarks: destinations.map(({ name, x, z }) => ({ x, z, r: 26, label: name.toUpperCase() })),
  spots: Object.fromEntries(destinations.map(({ key, name, x, z }) => [key, {
    label: name, blurb: `Meet at ${name}`, slots: [[x, z, 0]],
  }])),
  breaks: [],
  trees,
  radio: null,
})
