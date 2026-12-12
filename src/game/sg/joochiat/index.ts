import { registerDistrict } from '../../districts/active'
import { neighbourhood } from '../heritage/layout'
import * as layout from './layout'

const district = neighbourhood(layout)
const lane = layout.landmarks.find(l => l.key === 'eastlane')!

registerDistrict({
  ...district,
  // Follow the lane up to the return terrace without extending over Tembeling Road.
  landmarks: [
    ...district.landmarks,
    ...[11, 23, 46, 52].map(z => ({ x: lane.x, z, r: 7, label: lane.name.toUpperCase() })),
  ],
  id: 'joochiat',
  area: 'JOO CHIAT · KOON SENG ROAD',
  orbit: [0, 3, 25],
  orbitR: 8,
  breaks: [
    { x: -22, z: 82, face: Math.PI },
    { x: 7, z: 19, face: -Math.PI / 2 },
  ],
})
