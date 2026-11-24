import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../lib/palette'))
vi.mock('@shared/net/config', () => import('../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
import { customExpiryBad } from './status'

const NOW = new Date('2026-11-24T10:00:00+08:00')

describe('a custom "keep it until" date', () => {
  it('is refused when empty, so Enter cannot save it as "until I change it"', () => {
    expect(customExpiryBad('custom', '', NOW)).toBe(true)
  })

  it('is refused when it is already past', () => {
    expect(customExpiryBad('custom', '2026-11-23T09:00', NOW)).toBe(true)
  })

  it('is taken when it is ahead', () => {
    expect(customExpiryBad('custom', '2026-11-26T09:00', NOW)).toBe(false)
  })

  it('does not apply to the other choices', () => {
    for (const c of ['never', '1h', '4h', 'today', 'week'] as const) expect(customExpiryBad(c, '', NOW)).toBe(false)
  })
})
