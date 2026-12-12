import type { Pt } from '../osm'
import { R } from './palette'

// Dossier R8–R13. These keys are OSM building-part IDs; podium 407705492
// carries the park frontage of the enclosing six-storey outline 171999293.
type Finish = 'punched' | 'glass' | 'bands' | 'granite' | 'podium' | 'stone' | 'screen'
type Tower = { finish: Finish; color: string; height?: number }
export const towerOverrides: Record<number, Tower | undefined> = {
  // NE building parts share the glazing of the adjoining upper shaft (hero6).
  580002800: { finish: 'glass', color: R.BLUE_GLASS },
  580002801: { finish: 'glass', color: R.BLUE_GLASS },
  // 88 Market Street: July 2023 KartaView 1877793881 and the architect's
  // CapitaSpring design fact sheet. The OSM tower already has its real 280 m height.
  1157548671: { finish: 'punched', color: R.PAVILION_CORNICE },
  1157548672: { finish: 'punched', color: R.ALUMINIUM },
  106193385: { finish: 'stone', color: R.UOB_STONE },
  325793773: { finish: 'punched', color: R.ALUMINIUM, height: 280 },
  325793737: { finish: 'punched', color: R.ALUMINIUM },
  407705559: { finish: 'glass', color: R.DARK_GLASS },
  407705505: { finish: 'glass', color: R.DARK_GLASS },
  // OneMap 3D measuredheight, checked 2026-11-24: 210.011 m; OSM lists 190 m.
  46595418: { finish: 'glass', color: R.BLUE_GLASS, height: 210 },
  // The Arcade's tower part within OSM outline 171999284. OneMap 3D measuredheight, checked 2026-11-24: 83.819 m.
  172915362: { finish: 'screen', color: R.PAVILION_IVORY, height: 84 },
  106193388: { finish: 'bands', color: R.ALUMINIUM },
  407705571: { finish: 'granite', color: R.DARK_GLASS },
  46595387: { finish: 'glass', color: R.SEA_GLASS },
  172915346: { finish: 'glass', color: R.SEA_GLASS },
  407705492: { finish: 'podium', color: R.ALUMINIUM, height: 26 },
}

// R12 and OSM relations 14314582/14314584: stepped grey granite shafts.
for (const id of [
  335167781, 335167782, 335167783, 335167784, 335167785, 335167786, 335167790, 335167795, 335167796, 335167797, 335167805, 335167807, 335167809, 335167812,
  335167813, 335167814, 335167815, 335167816, 335167817, 335167818, 335167819, 335167820, 335167821, 335167822, 335167823, 335167824, 335167825, 335167826,
  1075244649, 1075244650, 1479638475, 1566728320, 1566728321, 1566728322, 1566728323, 1566728324, 1566728325, 1566728326, 1566728327, 1566728328,
  1566728333, 1566728334, 1566728335,
])
  towerOverrides[id] = { finish: 'stone', color: R.UOB_STONE }
for (const id of [463857990, 463857991, 463857992]) towerOverrides[id] = { finish: 'glass', color: R.DARK_GLASS }

// Dossier R7: the mapped ground-floor podium encloses the park-facing
// portico. Set back its western corner behind the piers of part 106193388.
// Retain the mapped frontage north of the portico. The recess is approximate.
export const podiumCornerOverrides: Record<number, { vertex: Pt; replacement: Pt[] } | undefined> = {
  171999336: {
    vertex: [19.31, 24.5],
    replacement: [[35, 27.3], [37, -3.3], [22.07, -4.4]],
  },
}

// The NE stack in hero6 has no OSM part between the lower shaft's 43 m
// roof (580002798) and the next section's mapped base at 51 m.
// The narrow 69–77 m stage supports an overhang. From hero6 a sightline
// crosses the underside of the 77 m floor before it reaches any wall.
export const northeastSetbacks = new Set([580002798, 580002800, 580002797, 580002801, 580002802, 406900505])
export const towerPartBase: Record<number, number | undefined> = { 580002800: 43 }

// Local metre estimates from the photographed elevations and mapped parts.
// R8 and Wenhong Ni's October 2021 park sphere. The gable is near the central cross-path.
export const westPodium = { minFrontage: 65, parkSideX: -40, sailCentreZ: -13, entryCentreZ: 3 }
export const chevronCrownEastLimit = 40 // R13: radial louvres on the curved park-facing end
export const republicGraniteTop = 67 // R11: approximate transition from granite to glass

// Chulia Street panorama, June 2024. The soffit height is estimated.
export const chuliaPodium = { id: 106193385, height: 11.8 }

// The Arcade's park end, part 1566589604 of 11 Collyer Quay: one dark recessed bay behind a pale lintel and
// square piers, narrow side openings and a raised name plate. March 2026 park approach (EU3LGnauuBRNNZkiXh2Szg, 54°)
// and June 2024 Malacca Street (TNlHlnnSxsMl--h90PsMWw, 87°), docs/fidelity/2026-12-02-plan-note-leftovers-references.md.
// Opening, recess, lintel and side openings are estimates. The recess stays behind the building's collider.
export const arcadeEntrance = {
  id: 1566589604,
  edge: [[17.25, 51.49], [12.35, 69.22]] as const satisfies readonly Pt[],
  width: 8,
  height: 3.6,
  depth: 2.5,
  lintelTop: 5.2,
  sideOpening: { width: 1.3, gap: 1.3, height: 3 },
}
/** True for the park-facing edge of The Arcade's west part, in either direction. */
export function isArcadeFront(a: Pt, b: Pt) {
  const [p, q] = arcadeEntrance.edge
  const near = (u: Pt, v: readonly number[]) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 0.05
  return (near(a, p) && near(b, q)) || (near(a, q) && near(b, p))
}

// Ocean Financial Centre's plaza. OSM roof part 1566589607 is the open steel-and-glass canopy over the plaza,
// not a solid block: a triangular grid of mostly pale panes with scattered colour, a silver fascia, rising from
// the tower to a high free edge over the De Souza Street end (Architect61 gives 27 m at the top). The car-park
// podium carries the planted wall above a shop band. June 2024 (TNlHlnnSxsMl--h90PsMWw, 112°) and March 2026
// (EU3LGnauuBRNNZkiXh2Szg, 126°), docs/fidelity/2026-12-02-plan-note-leftovers-references.md. Heights, fascia
// depth, panel pitch, column spacing and the planted extent are estimates.
export const ofcPlaza = {
  roof: 1566589607,
  /** The roof edge that meets the tower (part 1566589608). The canopy is lowest here. */
  towerEdge: [[72.78, 97.44], [10.16, 130.13]] as const satisfies readonly Pt[],
  low: 17,
  high: 24,
  fascia: 0.8,
  pitch: 2.5,
  columns: [0.3, 0.55, 0.8],
  greenWalls: [
    { id: 1566589605, from: 4.6, edges: [[[11.95, 70.83], [15.05, 75.71]], [[15.05, 75.71], [26.94, 94.47]], [[26.94, 94.47], [69.03, 108.26]]] },
    { id: 1566589606, from: 13.6, edges: [[[21.29, 81.44], [22.44, 77.81]], [[22.44, 77.81], [23.47, 74.53]], [[87.71, 102.08], [21.29, 81.44]]] },
  ] as { id: number; from: number; edges: [Pt, Pt][] }[],
}
