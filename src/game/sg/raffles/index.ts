import { inRaffles } from '../../../../shared/net/boatQuay'
import { BOUNDS } from '@shared/net/config'
import { registerDistrict } from '../../districts/active'
import { parkedColliders } from '../../traffic/simulation'
import { rafflesTraffic } from './traffic'
import { seatBlocks } from '../../sit/places'
import { colliders, ground, inPark, pavilions, plantedTrees, portal, progress, RAFFLES_SEATS, surface } from './layout'

// Raffles Place: the park between MRT exits A and B, ringed by towers, with Boat Quay on the river.

/** The spawn: on the centre path between the lawns, looking down the park at the Exit B pavilion. */
const spawn = (() => {
  const [x, z] = inPark(0, 13)
  const b = pavilions.find((p) => p.ref === 'B')!
  return { x, z, face: Math.atan2(b.x - x, b.z - z) }
})()

registerDistrict({
  id: 'raffles',
  bounds: BOUNDS.raffles,
  area: 'RAFFLES PLACE',
  colliders: [...colliders, ...seatBlocks(RAFFLES_SEATS, ground), ...parkedColliders(rafflesTraffic.parked)],
  closedToTravel: (x,z) => !inRaffles(x,z),
  surface,
  ground,
  seats: RAFFLES_SEATS,
  spawn,
  portal,
  arrival: { x: -14, z: 38, face: 1.6 },
  orbit: [-2, 3, -12],
  // close enough that the title orbit flies over the park, not through the towers around it (clear to 28 m)
  orbitR: 18,
  // look up at the towers
  pitchMin: -1.42,
  landmarks: [
    { x: progress.x, z: progress.z, r: 10, label: 'PROGRESS & ADVANCEMENT' },
    { x: -162.74, z: -195.74, r: 16, label: '28 BOAT QUAY' },
    { x: -130, z: -167, r: 24, label: 'BOAT QUAY' },
    { x: -111, z: -121, r: 28, label: 'UOB PLAZA ATRIUM' },
    { x: -2, z: -22, r: 9, label: 'RAFFLES PLACE MRT · EXIT B' },
    { x: -6, z: 25, r: 9, label: 'RAFFLES PLACE MRT · EXIT A' },
    { x: -20, z: 39, r: 6, label: 'PORTAL WALK' },
    { x: -2, z: 1, r: 32, label: 'RAFFLES PLACE PARK' },
  ],
  spots: {
    // Unrecognised saved hangouts and visiting profiles fall back to the first spot.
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
        [0, -20.5, 0],
        [-4, -18, 1],
        [3, -18, -1],
      ],
    },
    // Stored profiles refer to the old canteen ID.
    'raffles-canteen': {
      label: 'West promenade',
      blurb: 'Meet beside the park',
      slots: [
        [-19, 3, -1.57],
        [-17.9, 3.7, -1.57],
        [-17, 4.5, -1.57],
      ],
    },
    'raffles-walk': {
      label: 'East promenade',
      blurb: 'An afternoon break beside the lawn',
      slots: [
        [16, 8, -1],
        [17, 12, 2],
        [15, 3, 0.7],
      ],
    },
    'raffles-market-corner': {
      label: 'Malacca corner',
      blurb: 'Meet where Market Street turns into Malacca Street',
      slots: [[-125, 47, 0.8], [-124.25, 47.5, -1.6]],
    },
    'raffles-market-lobbies': {
      label: 'Market Street lobbies',
      blurb: 'Wait outside the office entrances',
      slots: [[-121, -12, 0.8], [-120.25, -11.5, -1.6]],
    },
    'raffles-market-gardens': {
      label: 'Market Street gardens',
      blurb: 'Meet by the roadside planting',
      slots: [[-117, -45, 0.8], [-116.25, -44.5, -1.6]],
    },
    'raffles-chulia': {
      label: 'Chulia Street',
      blurb: 'Meet at the northern crossing',
      slots: [[-110, -81, 0.8], [-109.25, -80.5, -1.6]],
    },
    'raffles-battery': {
      label: 'Battery Road',
      blurb: 'Walk north from the park towards Battery Road',
      slots: [[-12, -69, 0.8], [-11.25, -68.5, -1.6]],
    },
    'raffles-bronze': {
      label: 'North sculpture',
      blurb: 'Meet beside the bronze sculpture',
      slots: [[-5, -53, 0.8], [-4.25, -52.5, -1.6]],
    },
    'raffles-dalmeida': {
      label: 'D’Almeida Street',
      blurb: 'Wait at the southern street entrance',
      slots: [[-29, 74, 0.8], [-28.25, 74.5, -1.6]],
    },
    'raffles-change': {
      label: 'Change Alley',
      blurb: 'Meet at the park entrance to Change Alley',
      slots: [[18, -12, 0.8], [18.75, -11.5, -1.6]],
    },
  },
  breaks: [
    { x: -19, z: 3, face: -1.57 },
    { x: -18, z: 4.4, face: -1.6 },
    { x: 3, z: 7, face: -1 },
  ],
  radio: null,
  trees: plantedTrees.map(([x, z]) => ({ x, z })),
})
