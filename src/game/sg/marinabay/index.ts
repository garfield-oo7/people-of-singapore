import { registerDistrict } from '../../districts/active'
import { parkedColliders } from '../../traffic/simulation'
import { mbTraffic } from './traffic'
import { MB_SEATS, cameraObstacles, footbridges, benches, bounds, colliders, isWater, kiosk, plazaHeight, portal, spawn, trees } from './layout'

const solids = [...colliders(), ...parkedColliders(mbTraffic.parked)]

registerDistrict({
  id: 'marinabay',
  bounds,
  seats: MB_SEATS,
  closedToTravel: isWater,
  spawn,
  portal,
  arrival: spawn,
  colliders: solids,
  cameraColliders: [...solids, ...cameraObstacles()],
  arrivalPitch: -0.08,
  footbridges,
  ground: (x, z, feet) => plazaHeight(x, z, feet) + (Math.hypot(x - portal.x, z - portal.z) < 3.4 ? 0.1 : 0),
  surface: () => 'pavers',
  area: 'WATERFRONT PROMENADE',
  landmarks: [
    { ...portal, r: 5, label: 'PORTAL PLAZA' },
    { ...kiosk, r: 9, label: 'PROMENADE KIOSK' },
    { x: 6, z: 2, r: 14, label: 'MERLION PARK' },
    { x: 26, z: -22, r: 15, label: 'BAY LOOKOUT' },
    { x: -4, z: -24, r: 9, label: 'JUBILEE BRIDGE' },
    { x: -12, z: -97, r: 70, label: 'JUBILEE BRIDGE' },
    { x: 15, z: -195, r: 43, label: 'JUBILEE BRIDGE' },
    { x: 49, z: -249, r: 20, label: 'ESPLANADE WATERFRONT' },
    { ...spawn, r: 45, label: 'MERLION PARK' },
    { x: -44, z: 134, r: 72, label: 'ONE FULLERTON PROMENADE' },
  ],
  spots: {
    'mb-plaza': {
      label: 'STATUE PLAZA',
      blurb: 'At the foot of the Merlion',
      slots: [
        [1, 2, 1.55],
        [2, -2, 0.86],
        [1, 5, 1.95],
      ],
    },
    'mb-rail': {
      label: 'BAY LOOKOUT',
      blurb: 'Watch the lights come on across the water',
      slots: [
        [26, -23, 0.9],
        [31, -19, 1.1],
        [35, -15, 1.3],
      ],
    },
    'mb-steps': {
      label: 'FOUNTAIN STEPS',
      blurb: 'Meet on the stone steps beside the spray',
      slots: [
        [1.6, -1, 1.2],
        [4, 5.4, 2.6],
        [0.5, 4.6, 1.8],
      ],
    },
    'mb-kiosk': {
      label: 'PROMENADE KIOSK',
      blurb: 'In the shade by the promenade',
      slots: [
        [1, 31, 1.2],
        [2, 28, 1.4],
        [0, 34, 1.8],
      ],
    },
  },
  breaks: benches.map(([x, z]) => ({ x: x + 1, z, face: 1.55 })),
  trees: trees.map(([x, z]) => ({ x, z })),
  radio: [kiosk.x, 2, kiosk.z],
  orbit: [4, 3, 2],
})
