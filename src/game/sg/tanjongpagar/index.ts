import { registerDistrict, type Pose, type Surface } from '../../districts/active'
import type { DistrictId } from '../../districts/registry'
import { portalColliders } from '../../layout'
import { seatBlocks } from '../../sit/places'
import { insidePoly } from '../field'
import type { Pt } from '../osm'
import { TP_OSM } from './osm.generated'
import { curb, HEROES, KOPI_TABLES, KOPITIAM, kerbsAt, MRT_SIGN, nearestRoad, onArcade, STONE_TABLES, STOPS, stopPose, tpColliders, tpGround, TP_BOUNDS, TP_PORTAL, VOID_CORE } from './layout'
import { TP_SEATS, TP_TABLES } from './seats'

// Tanjong Pagar — the first Singapore district, built from OpenStreetMap.

export const TP_ID: DistrictId = 'tanjongpagar'

const parks = TP_OSM.areas.filter((a) => a.kind === 'park')

function surface(x: number, z: number): Surface {
  const d = curb(x, z)
  if (d < 0) return nearestRoad(x, z, 2)?.alley ? 'kota' : 'asphalt'
  if (onArcade(x, z)) return 'kota'
  if (parks.some((a) => insidePoly(x, z, a.poly))) return 'grass'
  return 'pavers'
}

const at = (f: (typeof HEROES)[number], u: number, d: number): Pt => [f.o[0] + f.ux[0] * u - f.out[0] * d, f.o[1] + f.ux[1] * u - f.out[1] * d]
const yawTo = (from: Pt, to: Pt) => Math.atan2(to[0] - from[0], to[1] - from[1])

// a five-foot way mid-row on the west side, between the stops
const westRow = HEROES.filter((f) => f.out[0] > 0.5 && f !== KOPITIAM)
const fiveFoot = westRow.reduce((a, f) => (Math.abs(at(f, f.width / 2, 1)[1] + 4) < Math.abs(at(a, a.width / 2, 1)[1] + 4) ? f : a))
const ff = [at(fiveFoot, 0.9, 1.0), at(fiveFoot, fiveFoot.width - 0.9, 1.0), at(fiveFoot, fiveFoot.width / 2, 1.3)]
const stop = stopPose(STOPS[0])
const stopSlot = (along: number, out: number): [number, number, number] => {
  const ax = -stop.nz
  const az = stop.nx
  return [stop.x + ax * along - stop.nx * out, stop.z + az * along - stop.nz * out, stop.yaw]
}
const [, eastKerb] = kerbsAt(-44)
const westKerb = kerbsAt(-44)[0]

export const TP_SPAWN: Pose = { x: westKerb - 1.3, z: -44, face: Math.PI }

const ground = (x: number, z: number) => tpGround(x, z) + (Math.hypot(x - TP_PORTAL.x, z - TP_PORTAL.z) < 3.4 ? 0.1 : 0)
/** Standing just behind the stool on one side of a kopitiam table, facing the table (a resident there sits down). */
const atKopi = ([x, z]: Pt, side: 1 | -1): [number, number, number] => [x + side * 1.45, z, -side * (Math.PI / 2)]
/** Standing behind the stone stool at angle `a` round a void-deck table, facing the table. */
const atStone = ([x, z]: Pt, a: number): [number, number, number] => [x + Math.sin(a) * 1.75, z + Math.cos(a) * 1.75, a + Math.PI]

registerDistrict({
  id: TP_ID,
  bounds: TP_BOUNDS,
  colliders: [...tpColliders, ...portalColliders(TP_PORTAL.x, TP_PORTAL.z, TP_PORTAL.face), ...seatBlocks(TP_SEATS, ground), ...TP_TABLES],
  ground,
  seats: TP_SEATS,
  surface,
  landmarks: [
    { x: TP_PORTAL.x, z: TP_PORTAL.z, r: 6, label: 'PORTAL PLAZA' },
    { x: KOPI_TABLES[2][0], z: KOPI_TABLES[2][1], r: 8, label: 'SEVEN STOOLS KOPITIAM' },
    { x: STOPS[0].x, z: STOPS[0].z, r: 6, label: `BUS STOP ${STOPS[0].ref}` },
    { x: STOPS[1].x, z: STOPS[1].z, r: 6, label: `BUS STOP ${STOPS[1].ref}` },
    { x: MRT_SIGN.x, z: MRT_SIGN.z, r: 4, label: `TO TANJONG PAGAR MRT · EXIT ${MRT_SIGN.exit.ref}` },
    { x: VOID_CORE[0], z: VOID_CORE[1], r: 12, label: 'VOID DECK · TG PAGAR PLAZA' },
    { x: -30, z: 18, r: 10, label: 'CRAIG ROAD' },
    { x: 0, z: 0, r: 80, label: 'TANJONG PAGAR ROAD' },
  ],
  area: 'CONSERVATION AREA',
  spawn: TP_SPAWN,
  portal: TP_PORTAL,
  arrival: { x: TP_PORTAL.x + 6.5, z: TP_PORTAL.z, face: TP_PORTAL.face },
  spots: {
    'tp-kopitiam': {
      label: 'KOPITIAM',
      blurb: 'Kopi-O at the corner coffee shop',
      slots: KOPI_TABLES.slice(0, 4).map((t, i) => atKopi(t, i % 2 ? 1 : -1)),
    },
    'tp-fivefoot': {
      label: 'FIVE-FOOT WAY',
      blurb: 'Out of the rain under the arcade',
      slots: ff.map((p) => [p[0], p[1], yawTo(p, [p[0] + fiveFoot.out[0], p[1] + fiveFoot.out[1]])]),
    },
    'tp-busstop': {
      label: 'BUS STOP',
      blurb: `Waiting at ${STOPS[0].ref}, ${STOPS[0].name}`,
      // clear of the shelter's back panel and bench, on the kerb side
      slots: [stopSlot(-2.5, 0.75), stopSlot(0.5, 0.65), stopSlot(-0.8, 0.9)],
    },
    'tp-voiddeck': {
      label: 'VOID DECK',
      blurb: 'Under Tanjong Pagar Plaza',
      slots: [
        atStone(STONE_TABLES[0], 3.84),
        atStone(STONE_TABLES[1], 2.27),
        [VOID_CORE[0] + 0.5, VOID_CORE[1] - 5.5, 0],
      ],
    },
    'tp-plaza': {
      label: 'CRAIG ROAD PLAZA',
      blurb: 'Under the angsana on Craig Road',
      slots: [
        [-27, 29, -0.8],
        [-24, 31, -2.2],
        [-29, 33, 2.4],
      ],
    },
  },
  breaks: KOPI_TABLES.slice(0, 4).map((t) => {
    const [x, z, face] = atKopi(t, 1)
    return { x, z, face }
  }),
  trees: [
    { x: -30, z: 26 },
    { x: -21, z: 41 },
  ],
  radio: [KOPI_TABLES[3][0], 2.4, KOPI_TABLES[3][1]],
  orbit: [(westKerb + eastKerb) / 2, 3, -20],
})
