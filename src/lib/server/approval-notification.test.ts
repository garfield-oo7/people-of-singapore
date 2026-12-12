import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  after: vi.fn<(fn: () => Promise<void>) => void>(),
  send: vi.fn(),
  select: vi.fn(),
}))
vi.mock('next/server', () => ({ after: mocks.after }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/server/env', () => ({ siteOrigin: () => 'http://localhost:3000' }))
vi.mock('@/lib/server/connect', () => ({
  asUser: () => ({ rpc: async () => ({ data: { ok: true, state: 'approved' }, error: null }) }),
  bearer: () => 'local',
}))
vi.mock('./dodo', () => ({ refundPayment: vi.fn() }))
vi.mock('./email/send', () => ({ sendTemplate: mocks.send }))
vi.mock('./supabaseAdmin', () => ({
  admin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.select }) }) }) }),
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  setting: vi.fn(),
}))
vi.mock('@/lib/server/supabaseAdmin', async () => await import('./supabaseAdmin'))
vi.mock('@/lib/server/applications', async () => await import('./applications'))

it('reports a datastore error resolving the approval email recipient', async () => {
  const error = { code: '08006', message: 'connection failure' }
  mocks.select.mockResolvedValue({ data: null, error })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const { POST } = await import('../../app/api/admin/approve/route')
    const response = await POST(new Request('http://localhost:3000', { method: 'POST', body: JSON.stringify({ id: 'local' }) }))
    expect(response.status).toBe(200)
    expect(mocks.select).not.toHaveBeenCalled()
    await mocks.after.mock.calls[0][0]()
    expect(mocks.select).toHaveBeenCalledOnce()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.any(String), error)
  } finally {
    log.mockRestore()
  }
})
