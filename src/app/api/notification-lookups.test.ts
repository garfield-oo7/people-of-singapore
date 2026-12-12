import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  getUser: vi.fn(),
  lookupApplication: vi.fn(),
  send: vi.fn(),
  after: vi.fn<(fn: () => Promise<void>) => void>(),
}))

vi.mock('next/server', () => ({ after: mocks.after }))
vi.mock('@/lib/server/env', () => ({ siteOrigin: () => 'http://localhost:3000' }))
vi.mock('@/lib/server/supabaseAdmin', () => ({ json: (body: unknown, status = 200) => Response.json(body, { status }) }))
vi.mock('@/lib/server/connect', () => ({
  asUser: () => ({ rpc: mocks.rpc, auth: { getUser: mocks.getUser } }),
  bearer: (req: Request) => req.headers.get('authorization'),
  emailRequest: mocks.send,
  emailMatch: mocks.send,
}))
vi.mock('@/lib/server/invites', () => ({ emailRedeemed: mocks.send }))
vi.mock('@/lib/server/applications', () => ({ lookupApplication: mocks.lookupApplication, emailApproved: mocks.send }))

import { POST as approve } from './admin/approve/route'
import { POST as respond } from './connect/respond/route'
import { POST as send } from './connect/send/route'
import { POST as redeem } from './invite/redeem/route'

const origin = 'http://localhost:3000'
const app = { id: 'application' }
const cases = [
  { post: send, body: { to: 'them', intent: 'meet' }, result: { ok: true, state: 'sent', other: 'them', intent: 'meet' }, args: ['me', 'them', 'meet', null, origin] },
  { post: respond, body: { id: 'request', accept: true }, result: { ok: true, state: 'matched', other: 'them', intent: 'meet' }, args: ['me', 'them', 'meet', origin] },
  { post: redeem, body: { code: 'invite', profile: {} }, result: { ok: true, state: 'redeemed' }, args: ['me', origin] },
  { post: approve, body: { id: 'application' }, result: { ok: true, state: 'approved' }, args: [app, origin] },
]

function request(body: object) {
  return new Request(origin, {
    method: 'POST',
    headers: { authorization: 'Bearer test' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'me' } } })
  mocks.lookupApplication.mockResolvedValue({ data: app, error: null })
  mocks.send.mockResolvedValue(undefined)
})

describe('notification lookups', () => {
  it.each(cases)('responds before doing the notification lookup for $result.state', async ({ post, body, result, args }) => {
    mocks.rpc.mockResolvedValue({ data: result, error: null })
    const res = await post(request(body))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(result)
    expect(mocks.getUser).not.toHaveBeenCalled()
    expect(mocks.lookupApplication).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.after).toHaveBeenCalledTimes(1)
    await mocks.after.mock.calls[0][0]()
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith(...args)
  })

  it.each(cases)('skips lookups when $result.state fails', async ({ post, body }) => {
    mocks.rpc.mockResolvedValue({ error: { message: 'failed', code: '08006' } })
    const res = await post(request(body))
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ ok: false, state: 'error' })
    expect(mocks.getUser).not.toHaveBeenCalled()
    expect(mocks.lookupApplication).not.toHaveBeenCalled()
    expect(mocks.after).not.toHaveBeenCalled()
  })

  it('keeps the decline payload private and skips the lookup', async () => {
    mocks.rpc.mockResolvedValue({ data: { state: 'declined', id: 'request', other: 'them' }, error: null })
    const res = await respond(request({ id: 'request', accept: false }))
    expect(await res.json()).toEqual({ ok: true, state: 'declined', id: 'request' })
    expect(mocks.getUser).not.toHaveBeenCalled()
    expect(mocks.after).not.toHaveBeenCalled()
  })

  it.each(cases)('keeps the successful $result.state response and logs a thrown lookup', async ({ post, body, result }) => {
    mocks.rpc.mockResolvedValue({ data: result, error: null })
    const lookup = post === approve ? mocks.lookupApplication : mocks.getUser
    const error = new Error('notification recipient unavailable')
    lookup.mockRejectedValueOnce(error)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const response = await post(request(body))
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual(result)
      await mocks.after.mock.calls[0][0]()
      expect(log).toHaveBeenCalledExactlyOnceWith(expect.any(String), error)
      expect(mocks.send).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })

  it.each(cases)('skips email for $result.state when the lookup returns no row', async ({ post, body, result }) => {
    mocks.rpc.mockResolvedValue({ data: result, error: null })
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    mocks.lookupApplication.mockResolvedValue({ data: null, error: null })
    const res = await post(request(body))
    expect(await res.json()).toEqual(result)
    await mocks.after.mock.calls[0][0]()
    expect(mocks.send).not.toHaveBeenCalled()
  })
})

it.each(cases.filter(({post}) => post !== approve))('reports a resolved Auth error in $result.state', async ({ post, body, result }) => {
  mocks.rpc.mockResolvedValue({ data: result, error: null })
  const error = new Error('auth temporarily unavailable')
  mocks.getUser.mockResolvedValue({ data: { user: null }, error })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    expect((await post(request(body))).status).toBe(200)
    await mocks.after.mock.calls[0][0]()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.any(String), error)
  } finally {
    log.mockRestore()
  }
})
