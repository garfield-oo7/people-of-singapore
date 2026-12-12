// The city map's colours: a dark slate board under the cream ground you can walk on. Built from the UI
// tokens (design.md §10.2) and the world palette; new map colours go here, never inline.
import { C, UI } from '@/lib/palette'

export const MAP = {
  /** the stage behind the map, past the drawn area */
  VOID: '#151822',
  /** land you can't reach */
  GROUND_OFF: '#1D2130',
  ROAD_OFF: '#323747',
  FOOT_OFF: '#292E3D',
  GRASS_OFF: '#2A4231',
  /** the walkable window: paving and road you can walk on */
  WALK: '#EFE3C8',
  SAND: '#D8B77A',
  WALK_ROAD: '#DDCFB0',
  GRASS: C.LEAF_MID,
  WATER: '#3D6F98',
  WATER_RIM: 'rgba(214, 236, 255, 0.4)',
  RIPPLE: 'rgba(232, 244, 255, 0.2)',
  BLDG: '#434A63',
  BLDG_OFF: '#2E3346',
  BLDG_EDGE: 'rgba(150, 160, 196, 0.5)',
  SHADOW: 'rgba(6, 8, 14, 0.5)',
  TREE: '#3F7A3E',
  TREE_HI: '#5E9C4E',
  BOUNDS: 'rgba(28, 31, 43, 0.55)',
  /** the portal: the brief's one purple accent (design.md §3.2 allows tiny accents) */
  PORTAL: '#B98CFF',
  ROUTE: UI.SAFFRON,
  LIVE: UI.OPEN,
  CONNECTED: UI.SAFFRON,
  INK: UI.INK,
  CREAM: UI.CREAM,
  CONE: 'rgba(255, 246, 229, 0.32)',
  CONE_END: 'rgba(255, 246, 229, 0)',
  VIGNETTE: 'rgba(10, 12, 18, 0.62)',
  VIGNETTE_END: 'rgba(10, 12, 18, 0)',
} as const
