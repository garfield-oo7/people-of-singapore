import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Msg, Receipt, View } from './chatModel'

// chat.ts wired to a stand-in server: the live channel's handlers, acknowledgement batches, inbox catch-up and
// the receipt refresh after a reconnect. The server keeps the real limits (200 ids a request, 200 inbox rows).

type Handler = (e: { payload: unknown }) => void

const env = vi.hoisted(() => ({
  supabase: null as unknown,
  sessionVersion: 0,
  threadId: null as string | null,
  view: { open: false, visible: true, threadId: null } as View,
}))

vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return env.supabase
  },
}))
vi.mock('./connect', () => ({
  useConnect: {
    getState: () => ({
      threadId: env.threadId,
      messageArrived: () => false,
      threadRead: () => {},
      setLive: () => {},
      load: async () => {},
      showThread: (id: string | null) => (env.threadId = id),
    }),
  },
  viewNow: () => env.view,
}))
vi.mock('./people/directory', () => ({
  directorySessionVersion: () => env.sessionVersion,
  useDirectory: { getState: () => ({ userId: 'me', me: { status: 'approved' } }) },
}))
vi.mock('./store', () => ({ useGame: { getState: () => ({}) } }))
vi.mock('./device', () => ({ perfHooks: false }))

const ME = 'me'
const THEM = 'them'
const msg = (id: string, n: number, over: Partial<Msg> = {}): Msg => ({
  id,
  connection_id: 'c1',
  sender_id: THEM,
  body: id,
  created_at: new Date(Date.UTC(2026, 10, 24, 0, 0, n)).toISOString(),
  delivered_at: null,
  seen_at: null,
  ...over,
})

type Call = { fn: string; args: Record<string, unknown> }

/** A server with a backlog of unacknowledged messages to you, a thread page, and receipts for your messages. */
type ServerOptions = {
  inbox?: Msg[]
  page?: Msg[]
  receipts?: Map<string, Receipt>
  /** fail this acknowledgement request (n counts them from 0) */
  failAck?: (ids: string[], n: number) => boolean
}

function server({ inbox = [], page = [], receipts = new Map(), failAck = () => false }: ServerOptions = {}) {
  const calls: Call[] = []
  const acked = new Set<string>()
  const handlers: Record<string, Handler> = {}
  let status: ((s: string) => void) | null = null
  let acks = 0
  const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
    calls.push({ fn, args })
    await Promise.resolve()
    if (fn === 'chat_inbox') return { data: inbox.filter((m) => !acked.has(m.id)).slice(0, 200), error: null }
    if (fn === 'thread_messages') return { data: page, error: null }
    if (fn === 'ack_messages') {
      const ids = args.p_ids as string[]
      if (ids.length > 200) return { data: { ok: false, state: 'too_many' }, error: null }
      if (failAck(ids, acks++)) return { data: null, error: { message: 'network' } }
      for (const id of ids) acked.add(id)
      return { data: { ok: true, state: 'acked', n: ids.length }, error: null }
    }
    if (fn === 'message_receipts') {
      const ids = args.p_ids as string[]
      if (ids.length > 200) return { data: { ok: false, state: 'too_many' }, error: null }
      return { data: { ok: true, state: 'ok', receipts: ids.map((id) => receipts.get(id)).filter(Boolean) }, error: null }
    }
    return { data: { ok: true }, error: null }
  }
  const channel = {
    on: (_kind: string, { event }: { event: string }, fn: Handler) => {
      handlers[event] = fn
      return channel
    },
    subscribe: (fn: (s: string) => void) => {
      status = fn
      return channel
    },
  }
  env.supabase = {
    rpc,
    auth: { getSession: async () => ({ data: { session: { user: { id: ME }, access_token: 'me-token' } } }) },
    realtime: { setAuth: async () => {} },
    channel: () => channel,
    removeChannel: async () => {},
  }
  return {
    calls,
    acked,
    emit: (event: string, payload: unknown) => handlers[event]?.({ payload }),
    status: (s: string) => status?.(s),
    of: (fn: string) => calls.filter((c) => c.fn === fn),
  }
}

let chat: typeof import('./chat')

beforeEach(async () => {
  vi.resetModules()
  env.sessionVersion = 0
  env.threadId = null
  env.view = { open: false, visible: true, threadId: null }
  chat = await import('./chat')
})

afterEach(() => {
  try {
    chat.stopChat()
  } finally {
    vi.useRealTimers()
  }
})

describe('chat after the account changes', () => {
  it('drops a thread response and broadcasts that belong to the previous account', async () => {
    const waiting = Promise.withResolvers<{ data: Msg[]; error: null }>()
    const s = server()
    const fixture = env.supabase as { rpc: (fn: string) => Promise<unknown> }
    const rpc = fixture.rpc
    fixture.rpc = (fn) => fn === 'thread_messages' ? waiting.promise : rpc(fn)
    await chat.startChat()
    const opening = chat.openThread('c1')
    env.sessionVersion++
    chat.stopChat()

    waiting.resolve({ data: [msg('old account only', 1)], error: null })
    s.emit('message', msg('old broadcast', 2))
    s.emit('typing', { connection_id: 'c1', from: THEM })
    s.status('SUBSCRIBED')
    await opening
    expect(chat.useChat.getState()).toMatchObject({ threads: {}, typing: {}, live: false })
    expect(s.calls).toEqual([])
  })
})

describe('receipts that arrive before their message', () => {
  it('a late Delivered does not overwrite an early Seen (Seen, Delivered, then the message twice)', async () => {
    const s = server()
    await chat.startChat()
    chat.useChat.setState({ threads: { c1: [] } })
    const m = msg('m1', 1, { sender_id: ME })
    s.emit('receipt', { connection_id: 'c1', receipts: [{ id: 'm1', delivered_at: '2026-11-24T00:00:02Z', seen_at: '2026-11-24T00:00:03Z' }] })
    s.emit('receipt', { connection_id: 'c1', receipts: [{ id: 'm1', delivered_at: '2026-11-24T00:00:02Z', seen_at: null }] })
    s.emit('message', m)
    s.emit('message', m)
    const list = chat.useChat.getState().threads.c1
    expect(list).toHaveLength(1)
    expect(list[0].seen_at).toBe('2026-11-24T00:00:03Z')
  })

  it('a receipt for another chat leaves the open chat’s list untouched', async () => {
    const s = server()
    await chat.startChat()
    const c1 = [msg('a', 1, { sender_id: ME })]
    chat.useChat.setState({ threads: { c1, c2: [msg('b', 2, { connection_id: 'c2', sender_id: ME })] } })
    s.emit('receipt', { connection_id: 'c2', receipts: [{ id: 'b', delivered_at: 'x', seen_at: null }] })
    expect(chat.useChat.getState().threads.c1).toBe(c1)
    expect(chat.useChat.getState().threads.c2[0].delivered_at).toBe('x')
  })
})

describe('sending', () => {
  it('does not dispatch a queued message using the next account', async () => {
    const s = server()
    const auth = Promise.withResolvers<{ data: { session: { user: { id: string }; access_token: string } } }>()
    const fixture = env.supabase as { auth: { getSession: () => typeof auth.promise } }
    fixture.auth.getSession = () => auth.promise
    const sending = chat.sendMessage('c1', 'first account only')
    env.sessionVersion++
    chat.stopChat()
    auth.resolve({ data: { session: { user: { id: THEM }, access_token: 'next-token' } } })

    await sending
    expect(s.of('send_message')).toEqual([])
    expect(chat.useChat.getState().threads).toEqual({})
  })

  it('puts the confirmed copy in server time order, even when their message landed while it was sending', async () => {
    const s = server()
    await chat.startChat()
    const later = msg('theirs', 30)
    const rpc = (env.supabase as { rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown> }).rpc
    ;(env.supabase as { rpc: unknown }).rpc = (fn: string, args: Record<string, unknown> = {}) => {
      if (fn !== 'send_message') return rpc(fn, args)
      return { setHeader: async (header: string, value: string) => {
        expect([header, value]).toEqual(['Authorization', 'Bearer me-token'])
        // their message arrives while yours is in flight; the server stamped yours earlier
        s.emit('message', later)
        return { data: { ok: true, state: 'sent', message: msg('mine', 10, { sender_id: ME, body: 'hello' }) }, error: null }
      } }
    }
    chat.useChat.setState({ threads: { c1: [msg('first', 1)] } })
    await chat.sendMessage('c1', 'hello')
    expect(chat.useChat.getState().threads.c1.map((m) => m.id)).toEqual(['first', 'mine', 'theirs'])
  })
})

describe('acknowledging a large backlog', () => {
  it('sends no request over 200 ids, acknowledges each inbox page before reading the next, and drains it', async () => {
    vi.useFakeTimers()
    // 450 waiting in the inbox, plus an open chat whose latest page holds 60 undelivered messages outside it
    const inbox = Array.from({ length: 450 }, (_, i) => msg(`in-${i}`, i, { connection_id: 'c9' }))
    const page = Array.from({ length: 60 }, (_, i) => msg(`open-${i}`, 1000 + i))
    const s = server({ inbox, page })
    env.threadId = 'c1'
    chat.useChat.setState({ threads: { c1: [] } })
    await chat.catchUpChat()
    await vi.advanceTimersByTimeAsync(400)
    const acks = s.of('ack_messages').map((c) => (c.args.p_ids as string[]).length)
    expect(Math.max(...acks)).toBeLessThanOrEqual(200)
    for (const m of [...inbox, ...page]) expect(s.acked.has(m.id)).toBe(true)
    // inbox, ack, inbox, ack, inbox, ack, inbox: never two inbox reads without the acknowledgement between them
    const order = s.calls.filter((c) => c.fn === 'chat_inbox' || (c.fn === 'ack_messages' && String((c.args.p_ids as string[])[0]).startsWith('in-')))
    expect(order.map((c) => c.fn)).toEqual(['chat_inbox', 'ack_messages', 'chat_inbox', 'ack_messages', 'chat_inbox', 'ack_messages'])
  })

  it('retries a failed request on its own, later, and keeps the ones that went through', async () => {
    vi.useFakeTimers()
    const ids = Array.from({ length: 250 }, (_, i) => `m-${i}`)
    // the second request (the last 50) fails once
    const s = server({ page: ids.map((id, i) => msg(id, i)), failAck: (_ids, n) => n === 1 })
    env.threadId = 'c1'
    chat.useChat.setState({ threads: { c1: [] } })
    await chat.catchUpChat()
    await vi.advanceTimersByTimeAsync(250)
    const first = s.of('ack_messages').map((c) => c.args.p_ids as string[])
    expect(first.map((x) => x.length)).toEqual([200, 50])
    expect(ids.slice(0, 200).every((id) => s.acked.has(id))).toBe(true)
    expect(ids.slice(200).some((id) => s.acked.has(id))).toBe(false)

    await vi.advanceTimersByTimeAsync(1_999)
    expect(s.of('ack_messages')).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(ids.every((id) => s.acked.has(id))).toBe(true)
    const retry = s.of('ack_messages').slice(2).map((c) => c.args.p_ids as string[])
    expect(retry).toEqual([ids.slice(200)])
  })

  it('stops reading the inbox when its acknowledgements fail instead of looping', async () => {
    const inbox = Array.from({ length: 300 }, (_, i) => msg(`in-${i}`, i, { connection_id: 'c9' }))
    const s = server({ inbox, failAck: () => true })
    await chat.catchUpChat()
    expect(s.of('chat_inbox')).toHaveLength(1)
    expect(s.of('ack_messages').every((c) => (c.args.p_ids as string[]).length <= 200)).toBe(true)
  })
})

describe('reconnecting', () => {
  it('refreshes the ticks of older loaded messages whose receipts were missed, in batches of 200', async () => {
    vi.useFakeTimers()
    const mine = Array.from({ length: 250 }, (_, i) => msg(`old-${i}`, i, { sender_id: ME, delivered_at: '2026-11-20T00:00:00Z' }))
    const seen = new Map(mine.map((m) => [m.id, { id: m.id, delivered_at: '2026-11-20T00:00:00Z', seen_at: '2026-11-24T09:00:00Z' }]))
    const s = server({ receipts: seen })
    await chat.startChat()
    chat.useChat.setState({ threads: { c1: mine } })
    s.status('SUBSCRIBED')
    await vi.waitFor(() => expect(chat.useChat.getState().threads.c1.every((m) => m.seen_at)).toBe(true), { timeout: 3000 })
    expect(s.of('message_receipts').map((c) => (c.args.p_ids as string[]).length)).toEqual([200, 50])
    expect(s.of('message_receipts').every((c) => c.args.p_conn === 'c1')).toBe(true)
    // nothing left to refresh: the next reconnect asks for nothing
    s.status('SUBSCRIBED')
    await vi.advanceTimersByTimeAsync(400)
    expect(s.of('message_receipts')).toHaveLength(2)
  })
})

describe('typing', () => {
  it('ignores a typing event from before their latest message', async () => {
    const s = server()
    await chat.startChat()
    s.emit('message', msg('m1', 5, { created_at: new Date(Date.now() - 1000).toISOString() }))
    s.emit('typing', { connection_id: 'c1', from: THEM, ttl: 6, at: new Date(Date.now() - 2000).toISOString() })
    expect(chat.useChat.getState().typing.c1).toBeUndefined()
    s.emit('typing', { connection_id: 'c1', from: THEM, ttl: 6, at: new Date().toISOString() })
    expect(chat.useChat.getState().typing.c1).toBeGreaterThan(Date.now())
  })
})
