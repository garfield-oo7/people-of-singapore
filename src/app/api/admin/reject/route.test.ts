import { describe, expect, it, vi } from 'vitest'

// REJECT says the same thing however it finds out another reviewer decided first: the conditional claim losing
// the race and the route's own read both answer 409 'conflict' (security audit 2026-11-24, g04).

vi.mock('@/lib/server/supabaseAdmin', () => ({
  isAdmin: async () => true,
  json: (body: unknown, status: number) => ({ body, status }),
  userFrom: async () => ({ id: 'reviewer-b' }),
}))
vi.mock('@/lib/server/applications', () => ({
  DECIDABLE: ['paid', 'under_review', 'refund_failed'],
  getApplication: async () => ({ id: 'app-1', status: 'approved', reason: null }),
  rejectAndRefund: async () => ({ ok: true, status: 'rejected' }),
}))

const { POST } = await import('./route')

describe('REJECT on an application that was already decided', () => {
  it('answers conflict, the same as losing the race', async () => {
    const res = (await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ id: 'app-1' }) }))) as unknown as {
      body: { status?: string }
      status: number
    }
    expect([res.status, res.body.status]).toEqual([409, 'conflict'])
  })
})
