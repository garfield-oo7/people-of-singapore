// Start a walk-to trip (the map's WALK TO, Find someone's GO). Stub until the travel builder
// generalises tracking to places; people and the portal already work through `track`.
import { useGame } from '../store'
import type { TravelTarget } from './target'

export function goTo(target: TravelTarget): void {
  const { track } = useGame.getState()
  if (target.kind === 'person') track(target.id)
  else if (target.kind === 'portal') track('portal')
  // 'place': implemented by the travel builder
}
