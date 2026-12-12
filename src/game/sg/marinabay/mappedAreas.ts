import type { Pt } from '../osm'
import { MB_OSM } from './osm.generated'

// Coping measured against OneMap and both aerials. The original corners tie into
// the jetty and southern plaza. The middle 144 m follows the corrected bank.
export const fullertonBank: [Pt, Pt] = [[-1.6494, 63.3905], [-50.1807, 198.966]]
function fullertonShore(ring: Pt[]): Pt[] {
  const north = ring.findIndex(([x, z]) => x === -0.36 && z === 47.92)
  const south = ring.findIndex(([x, z]) => x === -56.02 && z === 203.41)
  if (north < 0 || south < 0) return ring
  const corrected = ring.slice()
  if ((north + 1) % ring.length === south) corrected.splice(north + 1, 0, ...fullertonBank)
  if ((south + 1) % ring.length === north) corrected.splice(south + 1, 0, fullertonBank[1], fullertonBank[0])
  return corrected
}

export const marinaAreas = MB_OSM.areas.map(area =>
  area.id === 9542146 || area.id === 687917300 ? { ...area, poly: fullertonShore(area.poly) } : area)
