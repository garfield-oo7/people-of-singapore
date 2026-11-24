import { describe, expect, it } from 'vitest'
import { reviewProfile } from './profile'

// The review card renders whatever an application row holds. A row whose profile has the wrong JSON types (an
// old row, or one written before the database checked the shape) must render as text, not throw and take the
// whole review page down (security audit 2026-11-24, g01).

describe('reviewProfile', () => {
  it('keeps only fields of the types the card renders', () => {
    const p = reviewProfile({ name: 123, role: 'Designer', location: 5, skills: 'abc', portfolio: { href: 'x' } })
    expect(p).toEqual({ role: 'Designer' })
    expect((p.name ?? 'Unnamed').toUpperCase()).toBe('UNNAMED')
  })

  it('drops non-string skills', () => {
    expect(reviewProfile({ name: 'Ada Lovelace', role: 'Engineer', skills: ['react', 7, null, 'sql'] }).skills).toEqual(['react', 'sql'])
  })

  it('passes a well-formed profile through', () => {
    const good = {
      name: 'Ada Lovelace',
      role: 'Engineer',
      company: 'Analytical',
      location: 'Bishan',
      building: null,
      previously: 'Babbage & Co',
      skills: ['react'],
      portfolio: 'https://ada.example',
      linkedin: null,
      x: null,
      open_to_work: true,
    }
    expect(reviewProfile(good)).toEqual({
      name: 'Ada Lovelace',
      role: 'Engineer',
      company: 'Analytical',
      location: 'Bishan',
      previously: 'Babbage & Co',
      skills: ['react'],
      portfolio: 'https://ada.example',
      open_to_work: true,
    })
  })

  it('treats a profile that is not an object as empty', () => {
    expect(reviewProfile(['Ada'])).toEqual({})
    expect(reviewProfile(null)).toEqual({})
  })
})
