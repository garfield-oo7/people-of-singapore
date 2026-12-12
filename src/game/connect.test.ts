import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useConnect, type Conn } from './connect'

const rpc = vi.hoisted(() => vi.fn())
const auth = vi.hoisted(() => ({ userId: 'member', getSession: vi.fn(), setConnectOpen: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc, auth: { getSession: auth.getSession } } }))
vi.mock('./people/directory', () => ({
  useDirectory: { getState: () => ({ userId: auth.userId, me: { status: 'approved', id: auth.userId } }) },
}))
vi.mock('./store', () => ({ useGame: { getState: () => ({ connectOpen: true, setConnectOpen: auth.setConnectOpen }) } }))
vi.mock('./map/state', () => ({ isMapOpen: () => false }))
vi.mock('./net/useNet', () => ({ useNet: { getState: () => ({ status: 'off' }) } }))

function match(id: string): Conn {
  return {
    id,
    dir: 'out',
    intent: 'coffee',
    note: null,
    state: 'matched',
    created_at: '2026-12-01T13:00:00Z',
    decided_at: '2026-12-01T13:01:00Z',
    seen: true,
    other: { id: `member-${id}`, name: id, role: 'Designer', character: 'designer', location: 'Raffles Place' },
    last_message_at: null,
    unread: 0,
    last: null,
  }
}

const reply = (data: Conn[] | { ok: boolean }) => ({ data, error: null })
const unavailable = { data: null, error: { message: 'Unavailable' } }

beforeEach(() => {
  auth.userId = 'member'
  auth.setConnectOpen.mockClear()
  auth.getSession.mockReset().mockImplementation(async () => ({
    data: { session: { access_token: 'fixture-token', user: { id: auth.userId } } },
  }))
})

describe('unmatching', () => {
  const a = match('a')
  const b = match('b')

  beforeEach(() => {
    rpc.mockReset()
    useConnect.getState().reset()
    useConnect.setState({ items: [a, b], threadId: 'a' })
  })

  it('keeps the chat open when the removal request fails', async () => {
    rpc.mockResolvedValueOnce(unavailable)

    expect(await useConnect.getState().remove('a')).toBe(false)
    expect(useConnect.getState()).toMatchObject({ items: [a, b], threadId: 'a' })
  })

  it('needs a successful refresh to confirm an empty chat was removed', async () => {
    const refresh = Promise.withResolvers<typeof unavailable>()
    rpc.mockResolvedValueOnce(reply({ ok: false })).mockReturnValueOnce(refresh.promise)
    const removal = useConnect.getState().remove('a')
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('my_connections_v2'))
    useConnect.getState().reset()
    refresh.resolve(unavailable)

    expect(await removal).toBe(false)
  })

  it('keeps an older refresh from restoring the removed chat', async () => {
    const old = Promise.withResolvers<ReturnType<typeof reply>>()
    rpc.mockReturnValueOnce(old.promise).mockResolvedValueOnce(reply({ ok: false })).mockResolvedValueOnce(reply([b]))
    const previousList = useConnect.getState().load()
    useConnect.setState({ threadId: 'b' })

    expect(await useConnect.getState().remove('a')).toBe(true)
    old.resolve(reply([a, b]))
    await previousList

    expect(useConnect.getState()).toMatchObject({ items: [b], threadId: 'b' })
  })

  it('confirms overlapping removals without restoring an older list', async () => {
    const firstRefresh = Promise.withResolvers<ReturnType<typeof reply>>()
    rpc.mockResolvedValueOnce(reply({ ok: false })).mockReturnValueOnce(firstRefresh.promise)
    const first = useConnect.getState().remove('a')
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('my_connections_v2'))

    useConnect.setState({ threadId: 'b' })
    rpc.mockResolvedValueOnce(reply({ ok: false })).mockResolvedValueOnce(reply([]))
    expect(await useConnect.getState().remove('b')).toBe(true)
    firstRefresh.resolve(reply([b]))

    expect(await first).toBe(true)
    expect(useConnect.getState()).toMatchObject({ items: [], threadId: null })
  })

  it('does not apply a confirmed removal after resetting the session', async () => {
    const refresh = Promise.withResolvers<ReturnType<typeof reply>>()
    rpc.mockResolvedValueOnce(reply({ ok: true })).mockReturnValueOnce(refresh.promise)
    const removal = useConnect.getState().remove('a')
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('my_connections_v2'))
    useConnect.getState().reset()
    useConnect.setState({ items: [a], threadId: 'a' })
    refresh.resolve(reply([]))

    expect(await removal).toBe(false)
    expect(useConnect.getState()).toMatchObject({ items: [a], threadId: 'a' })
  })
})

describe('changing the signed-in account', () => {
  it.each(['send', 'respond'] as const)('discards a late match from %s without opening the next member’s tray', async (action) => {
    const response = Promise.withResolvers<Response>()
    const fetch = vi.fn().mockReturnValue(response.promise)
    vi.stubGlobal('fetch', fetch)
    try {
      const store = useConnect.getState()
      store.reset()
      useConnect.setState({ items: [match('old')], threadId: 'old' })
      const pending = action === 'send' ? store.send('other', 'coffee') : store.respond('old', true)
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))

      auth.userId = 'next'
      store.reset()
      const refresh = Promise.withResolvers<typeof unavailable>()
      rpc.mockReset().mockReturnValueOnce(refresh.promise)
      const list = store.load()
      expect(useConnect.getState()).toMatchObject({ items: [], threadId: null, matchId: null })
      refresh.resolve(unavailable)
      await list
      response.resolve(Response.json({ ok: true, state: 'matched', id: 'old' }))

      expect(await pending).toEqual({ ok: false, state: 'signed_out' })
      expect(rpc).toHaveBeenCalledTimes(1)
      expect(auth.setConnectOpen).not.toHaveBeenCalled()
      expect(useConnect.getState()).toMatchObject({ items: [], threadId: null, matchId: null, busy: false })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('does not send a pending request with the next member’s token', async () => {
    const session = Promise.withResolvers<Awaited<ReturnType<typeof auth.getSession>>>()
    auth.getSession.mockReturnValueOnce(session.promise)
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    try {
      const store = useConnect.getState()
      store.reset()
      const pending = store.respond('old', true)
      auth.userId = 'next'
      store.reset()
      session.resolve({ data: { session: { access_token: 'next-token', user: { id: 'next' } } } })

      expect(await pending).toEqual({ ok: false, state: 'signed_out' })
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
