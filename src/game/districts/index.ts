// Registers every built district (import once, early) and opens the one a guest starts in.
import '../sg/tanjongpagar'
import '../sg/raffles'
import '../sg/marinabay'
import '../sg/eastcoastpark'
import '../sg/sentosa'
import '../sg/kampongglam'
import '../sg/joochiat'
import '../sg/tiongbahru'
import { activateDistrict } from './active'
import { START_DISTRICT } from './registry'

activateDistrict(START_DISTRICT)
