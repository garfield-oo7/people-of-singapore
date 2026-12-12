import { registerDistrict } from '../../districts/active'
import { arrival, benches, colliders, destinations, ground, isWater, portal, spawn, surface, trees } from './layout'

const solids = colliders()

registerDistrict({
  id: 'sentosa',
  area: 'SENTOSA · PALAWAN BEACH',
  colliders: solids,
  // Keep the camera inside the suspension cables during a sideways turn.
  cameraColliders: [
    ...solids,
    { min: [-1.52, 0, 16], max: [-1.44, 7.2, 80] },
    { min: [1.44, 0, 16], max: [1.52, 7.2, 80] },
  ],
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
