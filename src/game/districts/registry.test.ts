import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import { DEFAULT_DISTRICT, parseRoom, ROOM_DISTRICTS } from '../../../shared/net/config'
import { districtInfo, districtOfLocation, DISTRICTS, homeDistrict, START_DISTRICT } from './registry'

it('offers the same destinations in Travel and the room server, including Sentosa', () => {
  expect(homeDistrict('Sentosa')).toBe('sentosa')
  expect(parseRoom('sentosa#2')).toEqual({ district: 'sentosa', shard: 2 })
  expect(DISTRICTS.filter(d => d.built).map(d => d.id).sort()).toEqual(ROOM_DISTRICTS.toSorted())
})

// Raffles Place is the default district (owner, 2026-11-24): one constant, and everything that falls back agrees.
describe('the default district', () => {
  it('is Raffles Place, built and with a room', () => {
    expect(DEFAULT_DISTRICT).toBe('raffles')
    expect(districtInfo(DEFAULT_DISTRICT).built).toBe(true)
    expect(ROOM_DISTRICTS).toContain(DEFAULT_DISTRICT)
  })

  it('is where a guest with no ?district= starts', () => {
    expect(START_DISTRICT).toBe(DEFAULT_DISTRICT)
  })

  it('is where unknown places and unbuilt districts land', () => {
    expect(districtOfLocation('Bishan').id).toBe('raffles')
    expect(homeDistrict('Bishan')).toBe('raffles')
    expect(homeDistrict('one-north')).toBe('raffles')
    expect(homeDistrict('Tiong Bahru')).toBe('tiongbahru')
    expect(homeDistrict('Joo Chiat')).toBe('joochiat')
    expect(homeDistrict('Kampong Gelam')).toBe('kampongglam')
    expect(homeDistrict('Kampong Glam')).toBe('kampongglam')
    expect(homeDistrict('Tanjong Pagar')).toBe('tanjongpagar')
  })
})
