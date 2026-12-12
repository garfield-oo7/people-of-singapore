import { registerDistrict } from '../../districts/active'
import { arrival, benches, colliders, destinations, ground, isWater, portal, spawn, surface, trees } from './layout'

registerDistrict({
  id: 'sentosa',
  area: 'SENTOSA · PALAWAN BEACH',
  colliders: colliders(),
  seats: benches,
  closedToTravel: isWater,
  ground,
  surface,
  spawn,
  portal,
  arrival,
  orbit: [0, 3, 79],
  orbitR: 35,
  landmarks: destinations.map(({ name, x, z }) => ({ x, z, r: 12, label: name.toUpperCase() })),
  spots: Object.fromEntries(
    destinations.map(({ key, name, x, z }) => [
      key,
      {
        label: name,
        blurb: `Meet at ${name}`,
        slots: [[x, z, 0]],
      },
    ]),
  ),
  breaks: [],
  trees,
  radio: null,
})
