import { registerDistrict } from '../../districts/active'
import { neighbourhood } from '../heritage/layout'
import * as layout from './layout'

registerDistrict({
  ...neighbourhood(layout),
  id: 'joochiat',
  area: 'JOO CHIAT · KOON SENG ROAD',
  orbit: [0, 3, 25],
  orbitR: 8,
  breaks: [
    { x: -22, z: 82, face: Math.PI },
    { x: 7, z: 19, face: -Math.PI / 2 },
  ],
})
