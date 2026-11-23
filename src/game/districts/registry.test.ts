import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import { DEFAULT_DISTRICT, ROOM_DISTRICTS } from '../../../shared/net/config'
import { districtInfo, districtOfLocation, homeDistrict, START_DISTRICT } from './registry'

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
    expect(homeDistrict('Tiong Bahru')).toBe('raffles')
    expect(homeDistrict('Tanjong Pagar')).toBe('tanjongpagar')
  })
})
