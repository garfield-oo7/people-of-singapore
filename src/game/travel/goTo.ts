// Start a walk-to trip (the map's WALK TO, Find someone's GO, a chat's FIND, the missions): the
// camera flies over to the target, then you walk there by yourself. A target in another district
// takes you to the portal first and on to it after the wipe.
import { isRoomDistrict, sceneDistrict, type DistrictId } from '../districts/registry'
import { approach, reachable } from '../nav'
import { bodies } from '../people/bodies'
import { getPeople } from '../people/directory'
import { placesOf } from '../sg/places'
import { useGame } from '../store'
import { useRoute } from './route'
import type { MapPlace, TravelTarget } from './target'

/** Whether you can walk to a place: inside its built district and reachable on foot. The map greys out the rest. */
export const walkable = (place: MapPlace) => reachable(place.district, place.x, place.z)

/** The district a target is in: people where they are now, else where they live. */
function districtOf(target: TravelTarget, here: DistrictId): DistrictId {
  if (target.kind === 'place') return target.place.district
  if (target.kind === 'portal') return target.to && isRoomDistrict(target.to) ? target.to : here
  if (bodies.has(target.id)) return here
  const person = getPeople().find((p) => p.id === target.id)
  return person ? sceneDistrict(person) : here
}

export function goTo(target: TravelTarget): void {
  const g = useGame.getState()
  if (target.kind === 'place' && !walkable(target.place)) {
    g.showToast(`YOU CAN'T WALK TO ${target.place.name.toUpperCase()}`, 'bad')
    return
  }
  const there = districtOf(target, g.district)
  g.startTrip({ target, via: there === g.district ? null : there })
}

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  // dev-only: scripted proofs (scripts/travel-proof.mjs) start trips to real places and read the route
  Object.assign(window, { __travel: { goTo, route: useRoute, places: placesOf, approach } })
}
