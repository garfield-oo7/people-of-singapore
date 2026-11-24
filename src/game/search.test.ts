import { beforeEach, describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../lib/palette'))
vi.mock('@shared/net/config', () => import('../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
import './districts'
import type { Profile } from './people/profiles'
import { useDirectory } from './people/directory'
import { searchPeople } from './search'

const NOW = Date.parse('2026-11-24T10:00:00+08:00')

const person = (id: string, goal?: Profile['status']): Profile => ({
  id,
  name: `Person ${id}`,
  role: 'Engineer',
  company: 'Bank',
  location: 'Raffles Place',
  openToWork: false,
  skills: [],
  links: {},
  character: 'developer',
  spot: { x: 0, z: 0, face: 0 },
  status: goal,
})

// the sample cast is in the directory too (and has goals of its own): look only at this test's people
const found = (q: string, now = NOW) =>
  searchPeople(q, 'all', () => undefined, now)
    .map((r) => r.p.id)
    .filter((id) => id.startsWith('t-'))

describe('find someone by their goal', () => {
  beforeEach(() => {
    useDirectory.setState({
      real: [
        person('t-live', { emoji: '🛶', text: 'Looking for a kayak buddy', expiresAt: NOW + 3600_000 }),
        person('t-forever', { emoji: '', text: 'Building a kayak rental app', expiresAt: null }),
        person('t-expired', { emoji: '🛶', text: 'Kayak at Marina Bay tonight', expiresAt: NOW - 60_000 }),
        person('t-none'),
      ],
    })
  })

  it('finds people whose live goal matches the words', () => {
    expect(found('kayak')).toEqual(expect.arrayContaining(['t-live', 't-forever']))
    expect(found('kayak buddy')).toEqual(['t-live'])
  })

  it('leaves out a goal once it has expired', () => {
    expect(found('kayak')).not.toContain('t-expired')
    expect(found('marina kayak')).toEqual([])
  })

  it('drops a goal from search the moment it runs out', () => {
    expect(found('kayak buddy', NOW + 3600_000 - 1)).toEqual(['t-live'])
    expect(found('kayak buddy', NOW + 3600_000)).toEqual([])
  })

  it('ranks a goal match above a match on a weaker field', () => {
    useDirectory.setState({
      real: [
        { ...person('t-skills'), skills: ['Kopi brewing'] },
        person('t-goal', { emoji: '☕', text: 'Anyone up for kopi?', expiresAt: null }),
      ],
    })
    expect(found('kopi')).toEqual(['t-goal', 't-skills'])
  })
})
