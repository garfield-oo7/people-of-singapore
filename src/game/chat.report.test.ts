import { beforeEach, describe, expect, it, vi } from 'vitest'

// A report that didn't go through (the daily limit, or an error) must leave the chat open: nothing was reported
// or blocked, so the reporter can still read the thread or try again (security audit 2026-11-24, g07 follow-up).

const reply: { data: unknown; error: unknown } = { data: null, error: null }
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: async () => reply } }))
const ended = vi.fn(async () => {})
vi.mock('./connect', () => ({ useConnect: { getState: () => ({ ended }) }, viewNow: () => null }))
vi.mock('./people/directory', () => ({ directorySessionVersion: () => 0, useDirectory: { getState: () => ({}), subscribe: () => () => {} } }))
// chat.ts also reaches the game store and device flags (U6); stand-ins as in chat.test.ts
vi.mock('./store', () => ({ useGame: { getState: () => ({}) } }))
vi.mock('./device', () => ({ perfHooks: false }))

const { reportMember } = await import('./chat')

describe('reportMember', () => {
  beforeEach(() => ended.mockClear())

  it('closes the thread once the report went through (it also blocks)', async () => {
    Object.assign(reply, { data: { ok: true }, error: null })
    expect(await reportMember('conn-1', 'spam')).toBe('ok')
    expect(ended).toHaveBeenCalled()
  })

  it('keeps the thread open past the daily limit', async () => {
    Object.assign(reply, { data: { ok: false, state: 'limit' }, error: null })
    expect(await reportMember('conn-1', 'spam')).toBe('limit')
    expect(ended).not.toHaveBeenCalled()
  })

  it('keeps the thread open when the report fails', async () => {
    Object.assign(reply, { data: null, error: { message: 'network' } })
    expect(await reportMember('conn-1', 'spam')).toBe('failed')
    expect(ended).not.toHaveBeenCalled()
  })
})
