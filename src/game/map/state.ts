// Whether the city map is open and what's selected on it. Its own store, so the game store stays as it is:
// other code asks isMapOpen(), and the map closes itself when anything else takes the screen.
import { create } from 'zustand'
import { look, releaseMacLook, requestLook } from '../player/input'
import { freePointerLook } from '../device'
import { bodies, player } from '../people/bodies'
import { useGame } from '../store'
import { useNet } from '../net/useNet'
import { useRoute } from '../travel/route'

export type MapSel = { kind: 'pin'; id: string } | { kind: 'person'; id: string } | null

type MapState = { open: boolean; sel: MapSel }

export const useMap = create<MapState>(() => ({ open: false, sel: null }))

export const isMapOpen = () => useMap.getState().open

/** Something else has the screen, or the camera is flying to someone: M does nothing. */
export function mapBlocked(): boolean {
  const g = useGame.getState()
  return (
    g.phase !== 'play' ||
    useNet.getState().status === 'replaced' ||
    !!g.openId ||
    g.searchOpen ||
    g.statusOpen ||
    g.connectOpen ||
    g.invitesOpen ||
    g.profileOpen ||
    g.portalOpen ||
    !!g.travel ||
    g.trackStage === 'fly' ||
    g.trackStage === 'hold'
  )
}

export function openMap() {
  const g = useGame.getState()
  if (g.paused) g.setPaused(false)
  if (mapBlocked()) return
  // open first: letting go of the mouse below must not read as "pause"
  useMap.setState({ open: true, sel: null })
  look.dragging = false
  if (freePointerLook) releaseMacLook()
  else if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock()
}

/** `relook`: the player closed it themselves, so hand the mouse back to the camera. */
export function closeMap(relook = true) {
  if (!useMap.getState().open) return
  useMap.setState({ open: false, sel: null })
  if (relook) requestLook()
}

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  // for scripts/map-shot.mjs: open the map, lay a route, find someone to mark live
  Object.assign(window, { __map: useMap, __route: useRoute, __bodies: bodies, __player: player })
}
