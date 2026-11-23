// The live walk-to trip, for the map and minimap to draw: the travel flow writes it, they read it.
import { create } from 'zustand'
import type { TravelTarget } from './target'

type Route = {
  /** Where the trip is headed, or null when no trip is running. */
  target: TravelTarget | null
  /** The current path from the player to the target, local metres [x, z], recomputed as you walk. */
  points: readonly (readonly [number, number])[]
  /** Where the target is (for the minimap's edge arrow and the map's target ring). */
  at: readonly [number, number] | null
  set: (r: Partial<Omit<Route, 'set'>>) => void
}

export const useRoute = create<Route>((set) => ({ target: null, points: [], at: null, set: (r) => set(r) }))
