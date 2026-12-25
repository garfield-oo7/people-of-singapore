import { describe, expect, it } from 'vitest'
import {
  applyReceipts,
  catchUp,
  chunks,
  coverOf,
  stashEarly,
  dayLabel,
  everyAtMost,
  isTyping,
  mergeThread,
  seenLabel,
  tickOf,
  toMarkSeen,
  typingAfter,
  undelivered,
  wantsJump,
  TYPING_MS,
  type Msg,
  type Receipt,
  type View,
} from './chatModel'

const ME = 'me'
const THEM = 'them'
const msg = (id: string, at: string, over: Partial<Msg> = {}): Msg => ({
  id,
  connection_id: 'c1',
  sender_id: THEM,
  body: `body ${id}`,
  created_at: `2026-11-24T${at}:00.000Z`,
  ...over,
})
const ids = (list: Msg[]) => list.map((m) => m.id)

describe('merging messages', () => {
  it('orders out-of-order arrivals by time and keeps one copy of a repeated message', () => {
    const a = msg('a', '01:00')
    const b = msg('b', '01:01')
    const c = msg('c', '01:02')
    let list = mergeThread([], [c])
    list = mergeThread(list, [a, c])
    list = mergeThread(list, [b, a])
    list = mergeThread(list, [c])
    expect(ids(list)).toEqual(['a', 'b', 'c'])
  })

  it('swaps your pending copy for the confirmed one, whichever arrives first', () => {
    const tmp = msg('tmp-1', '02:00', { sender_id: ME, body: 'hi', pending: true })
    const real = msg('m1', '02:00', { sender_id: ME, body: 'hi' })
    expect(mergeThread([tmp], [real])).toEqual([real])
    expect(mergeThread(mergeThread([tmp], [real]), [real])).toEqual([real])
  })

  it('never takes a receipt back when an older copy of the message arrives later', () => {
    const seen = msg('m1', '03:00', { sender_id: ME, delivered_at: '2026-11-24T03:01:00Z', seen_at: '2026-11-24T03:02:00Z' })
    const stale = msg('m1', '03:00', { sender_id: ME })
    const [m] = mergeThread([seen], [stale])
    expect(tickOf(m)).toBe('seen')
    expect(m.delivered_at).toBe('2026-11-24T03:01:00Z')
  })

  it('applies a receipt that arrived before its message, once the message shows up', () => {
    const r: Receipt = { id: 'm1', delivered_at: '2026-11-24T04:01:00Z', seen_at: null }
    const { list, early } = applyReceipts([], [r])
    expect(list).toEqual([])
    expect(early).toEqual([r])
    const [m] = mergeThread(list, [msg('m1', '04:00', { sender_id: ME })], new Map(early.map((x) => [x.id, x])))
    expect(tickOf(m)).toBe('delivered')
  })

  it('keeps an early seen when a late delivered for the same message also arrives before it', () => {
    const early = new Map<string, Receipt>()
    stashEarly(early, [{ id: 'm1', delivered_at: '2026-11-24T04:01:00Z', seen_at: '2026-11-24T04:02:00Z' }])
    stashEarly(early, [{ id: 'm1', delivered_at: '2026-11-24T04:01:00Z', seen_at: null }])
    const [m] = mergeThread([], [msg('m1', '04:00', { sender_id: ME })], early)
    expect(tickOf(m)).toBe('seen')
    expect(m.seen_at).toBe('2026-11-24T04:02:00Z')
  })

  it('keeps only the newest early receipts', () => {
    const early = new Map<string, Receipt>()
    stashEarly(early, Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, delivered_at: 'x', seen_at: null })), 4)
    expect([...early.keys()]).toEqual(['m2', 'm3', 'm4', 'm5'])
  })

  it('returns the same thread when a refresh or a receipt changes nothing, so the chat is not redrawn', () => {
    const list = [msg('a', '05:00', { delivered_at: 'x' }), msg('b', '05:01', { sender_id: ME, delivered_at: 'y' })]
    const again = list.map((m) => ({ ...m }))
    expect(mergeThread(list, again)).toBe(list)
    expect(mergeThread(list, again, new Map([['zz', { id: 'zz', delivered_at: 'x', seen_at: 'x' }]]))).toBe(list)
    expect(applyReceipts(list, [{ id: 'other', delivered_at: 'x', seen_at: 'x' }]).list).toBe(list)
    expect(applyReceipts(list, [{ id: 'b', delivered_at: 'y', seen_at: null }]).list).toBe(list)
    expect(applyReceipts(list, [{ id: 'b', delivered_at: 'y', seen_at: 'z' }]).list).not.toBe(list)
    expect(mergeThread(list, [msg('c', '05:02')])).not.toBe(list)
  })

  it('keeps seen when a delivered receipt arrives after it', () => {
    const list = [msg('m1', '05:00', { sender_id: ME })]
    const seen = applyReceipts(list, [{ id: 'm1', delivered_at: '2026-11-24T05:01:00Z', seen_at: '2026-11-24T05:02:00Z' }]).list
    const late = applyReceipts(seen, [{ id: 'm1', delivered_at: '2026-11-24T05:01:00Z', seen_at: null }]).list
    expect(tickOf(late[0])).toBe('seen')
  })
})

describe('requests the server takes', () => {
  it('splits 250 ids into requests of at most 200', () => {
    const ids = Array.from({ length: 250 }, (_, i) => `m${i}`)
    const parts = chunks(ids)
    expect(parts.map((p) => p.length)).toEqual([200, 50])
    expect(parts.flat()).toEqual(ids)
    expect(chunks([])).toEqual([])
  })
})

describe('ticks', () => {
  it('reads sending, sent, delivered, seen and failed from the message itself', () => {
    expect(tickOf(msg('a', '06:00', { pending: true }))).toBe('sending')
    expect(tickOf(msg('a', '06:00'))).toBe('sent')
    expect(tickOf(msg('a', '06:00', { delivered_at: 'x' }))).toBe('delivered')
    expect(tickOf(msg('a', '06:00', { delivered_at: 'x', seen_at: 'y' }))).toBe('seen')
    expect(tickOf(msg('a', '06:00', { failed: 'NOT SENT' }))).toBe('failed')
  })
})

describe('reconnect catch-up', () => {
  it('matches one-at-a-time delivery for a full ordered page without changing the loaded list', () => {
    const rows = Array.from({ length: 1200 }, (_, i) =>
      msg(String(i), '07:00', { created_at: new Date(1700000000000 + i).toISOString() }),
    )
    const loaded = rows.slice(0, 1000)
    const page = rows.slice(1000)
    const expected = page.reduce((list, m) => mergeThread(list, [m]), loaded)
    const result = catchUp({ c1: loaded }, page, new Map())
    expect(result.threads.c1).toEqual(expected)
    expect(result.deliver).toEqual(ids(page))
    expect(loaded).toEqual(rows.slice(0, 1000))
    expect(result.threads.c1[1000]).toBe(page[0])
  })

  it('orders late arrivals stably, keeping existing messages first on ties', () => {
    const loaded = [msg('b', '07:02'), msg('a', '07:02')]
    const page = [msg('z', '07:02'), msg('late', '07:01'), msg('y', '07:02')]
    const result = catchUp({ c1: loaded }, page)
    expect(ids(result.threads.c1)).toEqual(['late', 'b', 'a', 'z', 'y'])
    expect(result.deliver).toEqual(['z', 'late', 'y'])
    expect(ids(page)).toEqual(['z', 'late', 'y'])
  })

  it('fills loaded empty threads, leaves other lists alone and delivers unloaded repeats in place', () => {
    const loaded = { c1: [], c2: [], untouched: [msg('old', '07:00', { connection_id: 'untouched' })] }
    const other = msg('x', '07:01', { connection_id: 'unloaded' })
    const second = msg('b', '07:01', { connection_id: 'c2' })
    const page = [msg('a', '07:01'), other, second, msg('c', '07:02'), other, { ...second, id: 'd' }]
    const result = catchUp(loaded, page)
    expect(result.threads).not.toBe(loaded)
    expect(result.threads.untouched).toBe(loaded.untouched)
    expect(result.threads).not.toHaveProperty('unloaded')
    expect(ids(result.threads.c1)).toEqual(['a', 'c'])
    expect(ids(result.threads.c2)).toEqual(['b', 'd'])
    expect(result.deliver).toEqual(['a', 'x', 'b', 'c', 'x', 'd'])
  })

  it('keeps the order established before a repeated ID changes its timestamp', () => {
    const first = msg('a', '07:02')
    const second = msg('b', '07:01')
    const revised = msg('a', '07:01')
    const result = catchUp({ c1: [] }, [first, second, revised])
    expect(result.threads.c1).toEqual([second, revised])
    expect(result.deliver).toEqual(['a', 'b', 'a'])
  })

  it('keeps receipts across repeated IDs in the page and in the loaded thread', () => {
    const a = msg('a', '07:01', { seen_at: 'seen' })
    const b = msg('b', '07:02', { delivered_at: 'received' })
    const page = [b, msg('a', '07:01'), msg('b', '07:02')]
    const result = catchUp({ c1: [a] }, page)
    expect(result.threads.c1).toEqual([a, b])
    expect(result.deliver).toEqual(['b', 'a', 'b'])
    expect(catchUp(result.threads, [a, b]).threads.c1).toBe(result.threads.c1)
  })

  it('uses an exact ID before matching a pending echo by sender and body', () => {
    const pending = msg('tmp', '07:00', { sender_id: ME, body: 'hi', pending: true })
    const exact = msg('a', '07:02', { sender_id: ME, body: 'hi' })
    const echo = msg('b', '07:02', { sender_id: ME, body: 'hi' })
    const loaded = [pending, msg('a', '07:01')]
    expect(catchUp({ c1: loaded }, [exact, echo]).threads.c1).toEqual([echo, exact])
  })

  it('matches pending copies on either side, ignoring the same body from another sender', () => {
    const pending = msg('tmp', '07:00', { sender_id: ME, body: 'hi', pending: true })
    const other = msg('a', '07:01', { body: 'hi' })
    const echo = msg('b', '07:02', { sender_id: ME, body: 'hi' })
    expect(catchUp({ c1: [pending] }, [other, echo]).threads.c1).toEqual([other, echo])
    expect(catchUp({ c1: [] }, [pending, other, echo]).threads.c1).toEqual([other, echo])
  })

  it('applies early receipts to existing and incoming messages without spending them', () => {
    const a = msg('a', '07:00')
    const b = msg('b', '07:01')
    const c = msg('c', '07:02')
    const receipt = { delivered_at: 'received', seen_at: 'seen' }
    const early = new Map([a, c].map(({ id }) => [id, { id, ...receipt }]))
    expect(catchUp({ c1: [a] }, [b, c], early).threads.c1).toEqual([{ ...a, ...receipt }, b, { ...c, ...receipt }])
    expect(early.size).toBe(2)
  })

  it('inserts a single late message and reuses the list on replay', () => {
    const a = msg('a', '07:00')
    const b = msg('b', '07:01')
    const result = catchUp({ c1: [b] }, [a])
    expect(result).toEqual({ threads: { c1: [a, b] }, deliver: ['a'] })
    const replay = catchUp(result.threads, [a])
    expect(replay.threads).not.toBe(result.threads)
    expect(replay.threads.c1).toBe(result.threads.c1)
  })

  it('merges missed messages into loaded threads without duplicates and acknowledges all of them', () => {
    const loaded = { c1: [msg('a', '07:00'), msg('b', '07:01')] }
    const inbox = [msg('b', '07:01'), msg('c', '07:02'), msg('x', '07:03', { connection_id: 'c2' })]
    const r = catchUp(loaded, inbox)
    expect(ids(r.threads.c1)).toEqual(['a', 'b', 'c'])
    expect(r.threads.c2).toBeUndefined()
    expect(r.deliver).toEqual(['b', 'c', 'x'])
  })

  it('catching up twice changes nothing more', () => {
    const inbox = [msg('c', '07:02')]
    const once = catchUp({ c1: [msg('a', '07:00')] }, inbox)
    expect(catchUp(once.threads, inbox).threads).toEqual(once.threads)
  })

  it('acknowledges only their confirmed messages not yet delivered', () => {
    const list = [
      msg('a', '08:00'),
      msg('b', '08:01', { delivered_at: 'x' }),
      msg('mine', '08:02', { sender_id: ME }),
      msg('tmp', '08:03', { pending: true }),
    ]
    expect(undelivered(list, ME)).toEqual(['a'])
  })
})

describe('seen', () => {
  const list = [msg('a', '09:00'), msg('b', '09:01'), msg('mine', '09:02', { sender_id: ME }), msg('old', '08:00', { seen_at: 'x', delivered_at: 'x' })]
  const all = new Set(['a', 'b', 'mine', 'old'])
  const open: View = { open: true, visible: true, threadId: 'c1' }

  it('marks their unseen messages that are on screen in the chat you are looking at', () => {
    expect(toMarkSeen(open, 'c1', all, list, ME)).toEqual(['a', 'b'])
  })

  it('never marks a message scrolled off screen', () => {
    expect(toMarkSeen(open, 'c1', new Set(['b']), list, ME)).toEqual(['b'])
    expect(toMarkSeen(open, 'c1', new Set(), list, ME)).toEqual([])
  })

  it('never marks anything while the tab is hidden or the tray is closed', () => {
    expect(toMarkSeen({ ...open, visible: false }, 'c1', all, list, ME)).toEqual([])
    expect(toMarkSeen({ ...open, open: false }, 'c1', all, list, ME)).toEqual([])
  })

  it('never marks anything while something covers the tray: Playing Elsewhere, the warp, the portal, search, pause, a card or the map', () => {
    const clear = { travel: null, portalOpen: false, searchOpen: false, paused: false, openId: null, mapOpen: false }
    expect(coverOf(clear)).toBe(null)
    const covers = {
      elsewhere: { ...clear, elsewhere: true },
      travel: { ...clear, travel: { to: 'tanjongpagar', stage: 'cover' } },
      portal: { ...clear, portalOpen: true },
      search: { ...clear, searchOpen: true },
      pause: { ...clear, paused: true },
      card: { ...clear, openId: 'someone' },
      map: { ...clear, mapOpen: true },
    } as const
    for (const [name, state] of Object.entries(covers)) {
      const cover = coverOf(state)
      expect(cover).toBe(name)
      expect(toMarkSeen({ ...open, cover }, 'c1', all, list, ME)).toEqual([])
    }
    expect(toMarkSeen({ ...open, cover: null }, 'c1', all, list, ME)).toEqual(['a', 'b'])
  })

  it('never marks a chat that is not the one open', () => {
    expect(toMarkSeen({ ...open, threadId: 'c2' }, 'c1', all, list, ME)).toEqual([])
    expect(toMarkSeen({ ...open, threadId: null }, 'c1', all, list, ME)).toEqual([])
  })
})

describe('typing', () => {
  it('shows for its time to live after the last event, then expires', () => {
    const s = typingAfter({}, { type: 'typing', connId: 'c1', now: 1000 })
    expect(isTyping(s.c1, 1000 + TYPING_MS - 1)).toBe(true)
    expect(isTyping(s.c1, 1000 + TYPING_MS)).toBe(false)
    expect(isTyping(s.c2, 1000)).toBe(false)
  })

  it('a repeated event extends it, and the server ttl is honoured but capped', () => {
    let s = typingAfter({}, { type: 'typing', connId: 'c1', now: 0, ttl: 6 })
    s = typingAfter(s, { type: 'typing', connId: 'c1', now: 4000, ttl: 6 })
    expect(isTyping(s.c1, 9000)).toBe(true)
    expect(typingAfter({}, { type: 'typing', connId: 'c1', now: 0, ttl: 600 }).c1).toBe(10_000)
  })

  it('a late event shows only for what is left of its time, and an expired one not at all', () => {
    const now = Date.parse('2026-11-24T10:00:10Z')
    const late = typingAfter({}, { type: 'typing', connId: 'c1', now, ttl: 6, at: '2026-11-24T10:00:07Z' })
    expect(late.c1).toBe(Date.parse('2026-11-24T10:00:13Z'))
    const expired = {}
    expect(typingAfter(expired, { type: 'typing', connId: 'c1', now, ttl: 6, at: '2026-11-24T10:00:03Z' })).toBe(expired)
  })

  it('ignores typing from before their latest message (that message ended it)', () => {
    const now = Date.parse('2026-11-24T10:00:02Z')
    const s = {}
    const stale = { type: 'typing', connId: 'c1', now, ttl: 6, at: '2026-11-24T10:00:00.5Z', lastFrom: '2026-11-24T10:00:01Z' } as const
    expect(typingAfter(s, stale)).toBe(s)
    expect(typingAfter(s, { ...stale, lastFrom: '2026-11-24T09:59:00Z' }).c1).toBe(Date.parse('2026-11-24T10:00:06.5Z'))
  })

  it('falls back to the arrival time when the device clock and the server disagree by minutes', () => {
    const now = Date.parse('2026-11-24T10:10:00Z')
    expect(typingAfter({}, { type: 'typing', connId: 'c1', now, ttl: 6, at: '2026-11-24T10:00:00Z' }).c1).toBe(now + 6000)
  })

  it('their message ends it at once', () => {
    const s = typingAfter(typingAfter({}, { type: 'typing', connId: 'c1', now: 0 }), { type: 'message', connId: 'c1' })
    expect(isTyping(s.c1, 1)).toBe(false)
  })

  it('sends at most one typing event per interval for each chat', () => {
    let now = 0
    const sent: string[] = []
    const send = everyAtMost(3000, (k) => sent.push(`${k}@${now}`), () => now)
    for (now = 0; now <= 7000; now += 500) send('c1')
    send('c2')
    expect(sent).toEqual(['c1@0', 'c1@3000', 'c1@6000', 'c2@7500'])
  })
})

describe('day separators and seen times (Singapore time)', () => {
  const now = Date.parse('2026-11-24T04:00:00Z') // Tue 24 Nov, 12:00 SGT
  it('labels today, yesterday, this week and older days by the city calendar', () => {
    expect(dayLabel('2026-11-23T16:30:00Z', now)).toBe('TODAY') // 00:30 SGT on the 24th
    expect(dayLabel('2026-11-23T15:30:00Z', now)).toBe('YESTERDAY') // 23:30 SGT on the 23rd
    expect(dayLabel('2026-11-20T04:00:00Z', now)).toBe('FRIDAY')
    expect(dayLabel('2026-11-02T04:00:00Z', now)).toBe('2 NOV')
    expect(dayLabel('2025-12-31T04:00:00Z', now)).toBe('31 DEC 2025')
  })

  it('says when your last message was seen', () => {
    expect(seenLabel('2026-11-24T03:59:30Z', now)).toBe('SEEN JUST NOW')
    expect(seenLabel('2026-11-24T03:55:00Z', now)).toBe('SEEN 5M AGO')
    expect(seenLabel('2026-11-24T01:40:00Z', now)).toBe('SEEN 9:40 AM')
    expect(seenLabel('2026-11-23T04:00:00Z', now)).toBe('SEEN YESTERDAY')
    expect(seenLabel('2026-11-02T04:00:00Z', now)).toBe('SEEN 2 NOV')
  })
})

describe('jump to new', () => {
  const list = [msg('a', '10:00'), msg('b', '10:01')]
  it('offers it when their message lands while you are scrolled up', () => {
    expect(wantsJump('a', list, ME, false)).toBe(true)
  })
  it('not at the bottom, not for your own message, not on the first load, not for older pages', () => {
    expect(wantsJump('a', list, ME, true)).toBe(false)
    expect(wantsJump('a', [...list, msg('m', '10:02', { sender_id: ME })], ME, false)).toBe(false)
    expect(wantsJump(null, list, ME, false)).toBe(false)
    expect(wantsJump('b', [msg('z', '09:00'), ...list], ME, false)).toBe(false)
  })
})
