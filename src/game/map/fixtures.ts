// Stand-in places for building and testing the map before the points-of-interest builder fills placesOf().
// Never shipped: the map reads them only in development with ?places=fixture (data.ts), and in tests.
// Stations, parks and towers sit where the OSM snapshot puts them; the shops and cafés are real names placed
// by hand, so their spots are approximate.
import type { DistrictId } from '../districts/registry'
import type { MapPlace, PlaceKind } from '../travel/target'

type Row = [name: string, kind: PlaceKind, x: number, z: number, rank: number]

const RAFFLES: Row[] = [
  ['Raffles Place MRT Exit A', 'transit', -2.2, 33.7, 9],
  ['Raffles Place MRT Exit B', 'transit', 3.8, -34, 9],
  ['Raffles Place Park', 'park', -2, 8, 8],
  ['Singapore Land Tower', 'office', 57, -48, 7],
  ['BNI Tower', 'office', 28.2, -1.35, 6],
  ['UOB Plaza', 'office', -70, -120, 6],
  ['Change Alley', 'landmark', 20, -11, 5],
  ['Raffles Place MRT Exit C', 'transit', 17.6, 62.2, 5],
  ['Raffles Place MRT Exit D', 'transit', -38.5, 81.8, 5],
  ['Raffles Place MRT Exit G', 'transit', -36.8, -91.6, 5],
  ['Raffles Place MRT Exit H', 'transit', 9.7, -100.6, 5],
  ['Bank of Singapore Centre', 'office', -102, 16, 4],
  ['Income at Raffles', 'office', 115, 21, 4],
  ['Ya Kun Kaya Toast', 'cafe', 24, 26, 3],
  ['Toast Box', 'food', -24, -10, 3],
  ['Wine Connection', 'bar', 28, -30, 2],
  ['7-Eleven', 'shop', 22, 4, 1],
  ['Guardian', 'shop', -25, 20, 1],
  ['Cheers', 'shop', 18, -40, 1],
]

const TANJONG_PAGAR: Row[] = [
  ['Tanjong Pagar Plaza Market & Food Centre', 'food', -44, 99, 8],
  ['Tanjong Pagar MRT Exit A', 'transit', 170, 98, 8],
  ['After Craig Rd bus stop', 'transit', -7.1, -30.7, 7],
  ['Before Craig Rd bus stop', 'transit', 8.6, -8.4, 7],
  ['Duxton Plain Park', 'park', -94, -75, 6],
  ['Duxton Hill', 'landmark', -116, -64, 5],
  ['Tras Street', 'landmark', 70, 27, 4],
  ['Ya Kun Kaya Toast', 'cafe', 21, -40, 3],
  ['Toast Box', 'food', -17, 2, 3],
  ['The Daily Cut', 'food', 22, -12, 2],
  ['Sum Yi Tai', 'bar', 19, 10, 2],
  ['Guardian', 'shop', -16, -45, 1],
  ['7-Eleven', 'shop', -19, -22, 1],
  ['Cheers', 'shop', 20, 18, 1],
]

const build = (district: DistrictId, rows: Row[]): MapPlace[] =>
  rows.map(([name, kind, x, z, rank], i) => ({ id: `fixture:${district}:${i}`, district, name, kind, x, z, rank }))

export const FIXTURE_PLACES: Record<'raffles' | 'tanjongpagar', MapPlace[]> = {
  raffles: build('raffles', RAFFLES),
  tanjongpagar: build('tanjongpagar', TANJONG_PAGAR),
}
