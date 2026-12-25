import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('../districts/active', () => ({
  getDistrict: () => ({ spots: { first: { slots: [[0, 0, 0]] } } }),
}))
import { districtInfo, DISTRICTS, sceneDistrict } from '../districts/registry'
import { useNet } from '../net/useNet'
import * as directory from '../people/directory'
import { PEOPLE } from '../people/profiles'
import { useGame } from '../store'
import { PortalPicker } from './PortalPicker'

afterEach(() => {
  vi.restoreAllMocks()
  useGame.getInitialState().portalOpen = false
  directory.useDirectory.setState({ real: [] })
})

it('does no resident work when closed, even before layouts are registered', () => {
  const read = vi.spyOn(directory, 'getPeople')
  expect(renderToStaticMarkup(<PortalPicker />)).toBe('')
  expect(read).not.toHaveBeenCalled()
})

it.each([0, 1, 7, 8, 64, 1000])('renders the same district labels as separate scans with %i members', (size) => {
  // Zustand reads the initial snapshot during a server render.
  useGame.getInitialState().portalOpen = true
  const real = Array.from({ length: size }, (_, i) => ({
    ...PEOPLE[i % PEOPLE.length], id: String(i), spot: { x: 0, z: 0, face: 0 },
  }))
  directory.useDirectory.setState({ real })
  const people = size < 8 ? [...PEOPLE, ...real] : real
  const labels = DISTRICTS.filter(d => d.built).map(d => {
    const n = people.filter(p => sceneDistrict(p) === d.id).length
    return `${n} DESIGNER${n === 1 ? '' : 'S'}`
  })
  const read = vi.spyOn(directory, 'getPeople')
  const html = renderToStaticMarkup(<PortalPicker />)
  expect(html.match(/\d+ DESIGNERS?/g)).toEqual(labels)
  expect(html).toContain('COMING SOON')
  expect(html).not.toContain(' waiting')
  expect(read).toHaveBeenCalledTimes(1)
})

it('refreshes waiting counts when the directory changes and keeps online counts separate', () => {
  const marina = districtInfo('marinabay')
  const net = useNet.getInitialState()
  const original = { built: marina.built, status: net.status, cityCounts: net.cityCounts }
  try {
    useGame.getInitialState().portalOpen = true
    net.status = 'live'
    net.cityCounts = { raffles: 3 }
    marina.built = false
    // The sample cast includes two explicit visitors to Marina Bay.
    const before = renderToStaticMarkup(<PortalPicker />)
    expect(before).toContain('2 waiting · visiting Raffles Place')
    expect(before).toContain('3 ONLINE')

    const real = Array.from({ length: 8 }, (_, i) => ({
      ...PEOPLE[0], id: String(i), spot: { x: 0, z: 0, face: 0 },
    }))
    directory.useDirectory.setState({ real })
    const after = renderToStaticMarkup(<PortalPicker />)
    expect(after).not.toContain(' waiting')
    expect(after).toContain('8 DESIGNERS')
    expect(after).toContain('3 ONLINE')
  } finally {
    marina.built = original.built
    net.status = original.status
    net.cityCounts = original.cityCounts
  }
})
