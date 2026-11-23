import { BOUNDS } from '@shared/net/config'
import { registerDistrict } from '../../districts/active'
import { colliders, plantedTrees, portal, surface } from './layout'

// Raffles Place: the park between MRT exits A and B, ringed by towers, with Boat Quay on the river.

registerDistrict({
  id: 'raffles',
  bounds: BOUNDS.raffles,
  area: 'RAFFLES PLACE',
  colliders,
  surface,
  ground: (x, z) => (Math.hypot(x - portal.x, z - portal.z) < 3.4 ? 0.28 : surface(x, z) === 'grass' ? 0.19 : 0.1),
  spawn: { x: 8, z: 12, face: Math.PI + 0.25 },
  portal,
  arrival: { x: -14, z: 38, face: 1.6 },
  orbit: [-2, 3, -12],
  // look up at the towers
  pitchMin: -1.42,
  landmarks: [
    { x: -2, z: -22, r: 9, label: 'RAFFLES PLACE MRT · EXIT B' },
    { x: -6, z: 25, r: 9, label: 'RAFFLES PLACE MRT · EXIT A' },
    { x: -21, z: 3, r: 8, label: 'FIVE LEAVES CANTEEN' },
    { x: -20, z: 39, r: 6, label: 'PORTAL WALK' },
    { x: -2, z: 1, r: 32, label: 'RAFFLES PLACE PARK' },
  ],
  spots: {
    'raffles-lawn': {
      label: 'Park lawn',
      blurb: 'Lunch on the lawn at Raffles Place',
      slots: [
        [1, 6, 1],
        [3, 7, -1],
        [4, -8, 2],
      ],
    },
    'raffles-station': {
      label: 'MRT entrance',
      blurb: 'Meet at Exit B',
      slots: [
        [1, -19, 0],
        [-4, -18, 1],
        [3, -18, -1],
      ],
    },
    'raffles-canteen': {
      label: 'Lunch queue',
      blurb: 'Kopi and rice at Five Leaves',
      slots: [
        [-19, 3, -1.57],
        [-17.9, 3.7, -1.57],
        [-17, 4.5, -1.57],
      ],
    },
    'raffles-walk': {
      label: 'Covered walk',
      blurb: 'An afternoon break under the arcade',
      slots: [
        [16, 8, -1],
        [17, 12, 2],
        [15, 3, 0.7],
      ],
    },
  },
  breaks: [
    { x: -19, z: 3, face: -1.57 },
    { x: -18, z: 4.4, face: -1.6 },
    { x: 3, z: 7, face: -1 },
  ],
  radio: [-22, 2, 3],
  trees: plantedTrees.map(([x, z]) => ({ x, z })),
})
