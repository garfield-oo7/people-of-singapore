import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../lib/palette'))
vi.mock('@/lib/apply', () => import('../lib/apply'))
vi.mock('@shared/net/config', () => import('../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
import './districts'
import { joinPayload, payload, stepsFor, useOnboarding, type Draft } from './onboarding'
import { SUGGESTIONS } from './status'

const draft = (p: Partial<Draft>): Draft => ({ ...useOnboarding.getState().draft, name: 'Tan Wei Ling', role: 'Designer', ...p })

describe('the goal asked in signup', () => {
  it('is a step on both ways in, right after who you are', () => {
    for (const path of ['invite', 'pay'] as const) {
      const steps = stepsFor(path)
      expect(steps.indexOf('goal')).toBe(steps.indexOf('who') + 1)
    }
  })

  it('is not a step when a member edits their profile (they set it with N), so the edit rows keep their steps', () => {
    expect(stepsFor(null)).toEqual(['look', 'who', 'building', 'links', 'hangout', 'golive'])
  })

  it('offers seven suggestions', () => {
    expect(SUGGESTIONS).toHaveLength(7)
    expect(new Set(SUGGESTIONS.map((s) => s.text)).size).toBe(7)
  })

  it('goes with the join: a picked suggestion brings its emoji, typed words go as written', () => {
    const picked = SUGGESTIONS[0]
    expect(joinPayload(draft({ goalText: picked.text }))).toMatchObject({ note_text: picked.text, note_emoji: picked.emoji })
    expect(joinPayload(draft({ goalText: '  Looking for a badminton partner  ' }))).toMatchObject({
      note_text: 'Looking for a badminton partner',
      note_emoji: null,
    })
  })

  it('is left out when skipped, and cut to 100 characters', () => {
    expect(joinPayload(draft({ goalText: '   ' }))).not.toHaveProperty('note_text')
    expect(joinPayload(draft({ goalText: 'x'.repeat(140) })).note_text).toHaveLength(100)
  })

  it('never rides along on a profile edit, so saving another field keeps the goal you have', () => {
    const body = payload(draft({ goalText: 'Looking for a co-founder' }))
    expect(Object.keys(body).filter((k) => k.startsWith('note_'))).toEqual([])
  })
})
