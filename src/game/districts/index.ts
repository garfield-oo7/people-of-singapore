// Registers every built district (import once, early) and opens the one a guest starts in.
import '../sg/tanjongpagar'
import '../sg/raffles'
import '../sg/marinabay'
import '../sg/eastcoastpark'
import { activateDistrict } from './active'
import { START_DISTRICT } from './registry'

activateDistrict(START_DISTRICT)
