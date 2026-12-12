import { registerDistrict } from '../../districts/active'
import { arrival, benches, colliders, destinations, portal, spawn, surface, trees } from './layout'

registerDistrict({
  id: 'kampongglam',
  area: 'KAMPONG GELAM',
  colliders: colliders(),
  seats: benches,
  ground: () => 0,
  surface,
  spawn,
  portal,
  arrival,
  arrivalPitch: 0.02,
  orbit: [0, 3, 6],
  orbitR: 7,
  pitchMin: -0.8,
  landmarks: destinations.map(({ name, x, z }) => ({ x, z, r: 14, label: name.toUpperCase() })),
  spots: Object.fromEntries(
    destinations.map(({ key, name, x, z }) => [key, { label: name, blurb: `Meet at ${name}`, slots: [[x, z, Math.PI]] }]),
  ),
  breaks: [
    { x: -4, z: 45, face: Math.PI / 2 },
    { x: -103, z: 78, face: Math.PI },
  ],
  trees,
  radio: null,
})
