import { registerDistrict } from '../../districts/active'
import { neighbourhood } from '../heritage/layout'
import * as layout from './layout'

registerDistrict({
  ...neighbourhood(layout),
  id: 'tiongbahru',
  area: 'TIONG BAHRU · SENG POH ROAD',
  arrivalPitch: 0.09,
  orbit: [-42, 3, 8],
  orbitR: 10,
  breaks: [
    { x: -31, z: 4, face: Math.PI / 2 },
    { x: 54, z: -7, face: Math.PI },
  ],
})
