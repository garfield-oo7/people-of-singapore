import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import { DEFAULT_DISTRICT, parseRoom, ROOM_DISTRICTS } from '../../../shared/net/config'
import { districtInfo, districtOfLocation, DISTRICTS, homeDistrict, placeKind, placeLabel, sceneDistrict, START_DISTRICT } from './registry'
import { getDistrict, registerDistrict } from './active'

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

describe('profile locations', () => {
  it('trims and lowercases only, keeping display, home and visits distinct', () => {
    expect(homeDistrict(' \tKaMpOnG GeLaM\n')).toBe('kampongglam')
    for (const location of ['marinabay', 'Marina  Bay', 'Márina Bay', 'Ma\u0301rina Bay', ' @Sentosa', '']) {
      expect(placeKind(location)).toBe('local')
      expect(homeDistrict(location)).toBe(DEFAULT_DISTRICT)
    }
    expect(placeKind('@Sentosa')).toBe('city')
    expect(placeLabel('@Sentosa')).toBe('Sentosa')
    expect(placeLabel(' @Sentosa')).toBe(' @Sentosa, Singapore')
    expect(placeKind('one-north')).toBe('district')
    expect(districtOfLocation('one-north').id).toBe('onenorth')
    expect(sceneDistrict({ location: 'one-north' })).toBe(DEFAULT_DISTRICT)
    expect(sceneDistrict({ location: 'Sentosa', visiting: 'joochiat' })).toBe('joochiat')
  })

  it('takes the first name or title after prepends, reordering, replacements and edits', () => {
    const original = [...DISTRICTS]
    const marina = districtOfLocation('Marina Bay')
    const alias = { ...districtInfo('tanjongpagar'), title: 'MARINA BAY' }
    try {
      DISTRICTS.unshift(alias)
      expect(districtOfLocation('Marina Bay')).toBe(alias)
      DISTRICTS.reverse()
      expect(districtOfLocation('Marina Bay')).toBe(marina)
      DISTRICTS.reverse()
      const replacement = { ...alias }
      DISTRICTS[0] = replacement
      expect(districtOfLocation('Marina Bay')).toBe(replacement)
      replacement.title = ' Marina Bay '
      expect(districtOfLocation('Marina Bay')).toBe(marina)
      replacement.name = 'Márina Bay'
      expect(districtOfLocation('MÁRINA BAY')).toBe(replacement)
      expect(homeDistrict('Ma\u0301rina Bay')).toBe(DEFAULT_DISTRICT)
    } finally {
      DISTRICTS.splice(0, DISTRICTS.length, ...original)
    }
    expect(districtOfLocation('Marina Bay')).toBe(marina)
  })

  it('resolves the latest registered layout independently of profile names', async () => {
    await import('../sg/raffles')
    const original = getDistrict('raffles')
    const replacement = { ...original, area: 'New layout' }
    const location = 'Raffles Place'
    expect(getDistrict(homeDistrict(location))).toBe(original)
    try {
      registerDistrict(replacement)
      expect(getDistrict(homeDistrict(location))).toBe(replacement)
      expect(placeKind(replacement.area)).toBe('local')
    } finally {
      registerDistrict(original)
    }
  })
})
