import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@/lib/apply', () => import('../../lib/apply'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
import { goalNeed } from './GoalNudge'

const NOW = Date.parse('2026-11-24T10:00:00+08:00')

describe('ADD YOUR GOAL asks', () => {
  it('a member with no goal', () => {
    expect(goalNeed(true, null, NOW)).toBe('missing')
    expect(goalNeed(true, { text: ' ', emoji: '', expiresAt: null }, NOW)).toBe('missing')
  })

  it('a member whose goal ran out, saying so', () => {
    expect(goalNeed(true, { text: 'Looking for early users', emoji: '🧪', expiresAt: NOW - 1 }, NOW)).toBe('expired')
  })

  it('nobody with a live goal, and never a guest or an applicant', () => {
    expect(goalNeed(true, { text: 'Looking for early users', emoji: '🧪', expiresAt: NOW + 60_000 }, NOW)).toBe(null)
    expect(goalNeed(true, { text: '', emoji: '☕', expiresAt: null }, NOW)).toBe(null)
    expect(goalNeed(false, null, NOW)).toBe(null)
  })
})
