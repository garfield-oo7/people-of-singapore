// Registers every built district (import once, early). Tanjong Pagar is the default.
import './tanjongpagar'
import './tiongbahru'
import { activateDistrict } from './active'

activateDistrict('tanjongpagar')
