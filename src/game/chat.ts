import { create } from 'zustand'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { useConnect, viewNow } from './connect'
import { useDirectory } from './people/directory'
import {
  TYPING_EVERY_MS,
  applyReceipts,
  catchUp,
  everyAtMost,
  mergeThread,
  onScreenThread,
  toMarkSeen,
  typingAfter,
  undelivered,
  type Msg,
  type Receipt,
} from './chatModel'

// CHAT (CLAUDE.md Phase 5G): one thread per match, inside the city. Messages are written through
// send_message() and read through thread_messages() (supabase/migrations/20261011080848_chat_phase_a.sql). New ones
// arrive live on your own private channel "user:<id>"; if that channel is down, the minute-by-minute
// catch-up from Session.tsx still brings them in.
// Ticks and typing (parity U6, supabase/migrations/20261125000200_chat_receipts.sql): this client tells the server
// when it received their messages (delivered) and when one was on screen in the open chat (seen), and hears
// the same about yours as 'receipt' events. How messages merge and what counts as seen is in chatModel.ts.

export type { Msg } from './chatModel'

/** Longest message (same as the database). */
export const MSG_MAX = 500
const PAGE = 50

const SEND_ERRORS: Record<string, string> = {
  not_found: 'NOT SENT · THIS CHAT HAS ENDED',
  not_member: 'NOT SENT · ONLY PEOPLE IN THE CITY CAN CHAT',
  too_long: `NOT SENT · KEEP IT UNDER ${MSG_MAX} CHARACTERS`,
  slow_down: 'NOT SENT · THAT’S A LOT OF MESSAGES, GIVE IT A MINUTE',
  error: 'NOT SENT',
}

type ChatState = {
  /** loaded threads, oldest first */
  threads: Record<string, Msg[]>
  /** older messages exist on the server */
  more: Record<string, boolean>
  /** a thread that couldn't be loaded */
  failed: Record<string, boolean>
  live: boolean
  /** chat id → when their "typing…" expires (ms) */
  typing: Record<string, number>
}

const EMPTY_STATE: ChatState = { threads: {}, more: {}, failed: {}, live: false, typing: {} }
export const useChat = create<ChatState>(() => ({ ...EMPTY_STATE }))

const me = () => useDirectory.getState().userId ?? ''

/** Receipts that arrived before their message (yours from another tab, or a send still in flight). */
const early = new Map<string, Receipt>()

/** Merges messages into a loaded thread and spends the early receipts it used. */
function merge(connId: string, incoming: Msg[]) {
  useChat.setState((s) => {
    const list = s.threads[connId]
    if (!list) return s
    const next = mergeThread(list, incoming, early)
    for (const m of next) early.delete(m.id)
    return { threads: { ...s.threads, [connId]: next } }
  })
}

// ---------------------------------------------------------------------------
// acknowledgements: delivered (received here) and seen (on screen in the open chat)
// ---------------------------------------------------------------------------

const ackQueue = { delivered: new Set<string>(), seen: new Set<string>() }
/** asked for, or acknowledged: never ask twice */
const ackSent = { delivered: new Set<string>(), seen: new Set<string>() }
let ackTimer: ReturnType<typeof setTimeout> | null = null

function queueAck(kind: 'delivered' | 'seen', ids: string[]) {
  const fresh = ids.filter((id) => !ackSent[kind].has(id))
  if (!fresh.length) return
  for (const id of fresh) ackQueue[kind].add(id)
  ackTimer ??= setTimeout(flushAcks, 250)
}

async function flushAcks() {
  ackTimer = null
  if (!supabase) return
  // seen is decided again now: the tab may have been hidden, or the chat closed, since the message was on screen
  const view = viewNow()
  const seen = [...ackQueue.seen].filter((id) => {
    const m = findMsg(id)
    return m && toMarkSeen(view, m.connection_id, new Set([id]), [m], me()).length > 0
  })
  const delivered = [...ackQueue.delivered].filter((id) => !seen.includes(id))
  ackQueue.seen.clear()
  ackQueue.delivered.clear()
  const send = async (kind: 'delivered' | 'seen', ids: string[]) => {
    if (!ids.length) return
    for (const id of ids) ackSent[kind].add(id)
    const { data, error } = await supabase!.rpc('ack_messages', { p_ids: ids, p_kind: kind })
    if (error || !(data as { ok?: boolean } | null)?.ok) {
      // let a later look try again
      for (const id of ids) ackSent[kind].delete(id)
      return
    }
    // seen here too, so this client doesn't count them again
    if (kind === 'seen') {
      const at = new Date().toISOString()
      setReceipts(ids.map((id) => ({ id, delivered_at: at, seen_at: at })))
    }
  }
  await Promise.all([send('seen', seen), send('delivered', delivered)])
}

function findMsg(id: string): Msg | undefined {
  for (const list of Object.values(useChat.getState().threads)) {
    const m = list.find((x) => x.id === id)
    if (m) return m
  }
}

/** Receipts for messages in any loaded thread; the rest wait in `early` for their message. */
function setReceipts(receipts: Receipt[]) {
  useChat.setState((s) => {
    let left = receipts
    const threads = { ...s.threads }
    for (const [id, list] of Object.entries(threads)) {
      const r = applyReceipts(list, left)
      threads[id] = r.list
      left = r.early
    }
    for (const r of left) early.set(r.id, r)
    // keep the waiting list small: a receipt for a message this tab never loads is dropped eventually
    while (early.size > 500) early.delete(early.keys().next().value!)
    return { threads }
  })
}

/** The Thread reports which of the messages are on screen; the ones that count are marked seen. */
export function noteOnScreen(connId: string, visibleIds: ReadonlySet<string>) {
  const list = useChat.getState().threads[connId]
  if (list) queueAck('seen', toMarkSeen(viewNow(), connId, visibleIds, list, me()))
}

// ---------------------------------------------------------------------------
// typing
// ---------------------------------------------------------------------------

/** You're typing in this chat: tell them, at most every few seconds. */
export const sendTyping = everyAtMost(TYPING_EVERY_MS, (connId) => {
  void supabase?.rpc('send_typing', { p_conn: connId }).then(undefined, () => {})
})

// ---------------------------------------------------------------------------
// threads
// ---------------------------------------------------------------------------

/** Fetches a thread's newest page and merges it in (nothing else: no panel, no read). True if it loaded. */
async function fetchThread(connId: string) {
  if (!supabase) return false
  const { data, error } = await supabase.rpc('thread_messages', {
    p_conn: connId,
    p_limit: PAGE,
  })
  if (error) {
    useChat.setState((s) => ({ failed: { ...s.failed, [connId]: true } }))
    return false
  }
  const list = (data ?? []) as Msg[]
  useChat.setState((s) => {
    const had = s.threads[connId]
    const next = mergeThread(had ?? [], list, early)
    for (const m of next) early.delete(m.id)
    return {
      threads: { ...s.threads, [connId]: next },
      // a refresh of a thread already scrolled back keeps what it knew about older pages
      more: { ...s.more, [connId]: had ? (s.more[connId] ?? false) || list.length === PAGE : list.length === PAGE },
      failed: { ...s.failed, [connId]: false },
    }
  })
  queueAck('delivered', undelivered(list, me()))
  return true
}

/** Opens a thread: the last messages, then marks it read. */
export async function openThread(connId: string) {
  useConnect.getState().showThread(connId)
  if (await fetchThread(connId)) useConnect.getState().threadRead(connId)
}

/** Scrolling up: the page before the oldest loaded message. */
export async function loadOlder(connId: string) {
  const list = useChat.getState().threads[connId]
  const oldest = list?.find((m) => !m.pending && !m.failed)
  if (!supabase || !oldest || !useChat.getState().more[connId]) return
  const { data, error } = await supabase.rpc('thread_messages', {
    p_conn: connId,
    p_before: oldest.created_at,
    p_limit: PAGE,
  })
  if (error) return
  const older = (data ?? []) as Msg[]
  merge(connId, older)
  useChat.setState((s) => ({ more: { ...s.more, [connId]: older.length === PAGE } }))
  queueAck('delivered', undelivered(older, me()))
}

/**
 * Catch-up, after the live channel comes back and every minute (Session.tsx): messages to you this client
 * never acknowledged, and the open chat's messages with their latest ticks. Opens nothing, marks nothing seen.
 */
export async function catchUpChat() {
  if (!supabase || !me() || useDirectory.getState().me?.status !== 'approved') return
  const open = useConnect.getState().threadId
  const [{ data, error }] = await Promise.all([supabase.rpc('chat_inbox'), open && open in useChat.getState().threads ? fetchThread(open) : null])
  if (error) return
  const inbox = (data ?? []) as Msg[]
  if (!inbox.length) return
  useChat.setState((s) => {
    const r = catchUp(s.threads, inbox, early)
    return { threads: r.threads }
  })
  queueAck('delivered', inbox.map((m) => m.id))
}

/** Sends at once on screen, confirms with the server; a failure stays visible with a retry. */
export async function sendMessage(connId: string, raw: string, retryId?: string) {
  const uid = me()
  const body = raw.trim()
  if (!supabase || !uid || !body) return
  const tmpId = retryId ?? `tmp-${crypto.randomUUID()}`
  const tmp: Msg = {
    id: tmpId,
    connection_id: connId,
    sender_id: uid,
    body,
    created_at: new Date().toISOString(),
    pending: true,
  }
  useChat.setState((s) => ({
    threads: {
      ...s.threads,
      [connId]: [...(s.threads[connId] ?? []).filter((m) => m.id !== tmpId), tmp],
    },
  }))

  const { data, error } = await supabase.rpc('send_message', {
    p_conn: connId,
    p_body: body,
  })
  const r = (data ?? null) as {
    ok: boolean
    state: string
    message?: Msg
  } | null
  if (error || !r?.ok || !r.message) {
    const why = SEND_ERRORS[r?.state ?? 'error'] ?? SEND_ERRORS.error
    useChat.setState((s) => ({
      threads: {
        ...s.threads,
        [connId]: (s.threads[connId] ?? []).map((m) => (m.id === tmpId ? { ...m, pending: false, failed: why } : m)),
      },
    }))
    if (r?.state === 'not_found') void useConnect.getState().load()
    return
  }
  const real = r.message
  useChat.setState((s) => {
    const list = s.threads[connId] ?? []
    // the live channel may have delivered the confirmed copy first; a receipt may even have beaten both
    const swapped = list.some((m) => m.id === real.id) ? list.filter((m) => m.id !== tmpId) : list.map((m) => (m.id === tmpId ? real : m))
    const next = mergeThread(swapped, [], early)
    early.delete(real.id)
    return { threads: { ...s.threads, [connId]: next } }
  })
  useConnect.getState().messageArrived(real, true)
}

// ---------------------------------------------------------------------------
// the live channel
// ---------------------------------------------------------------------------

/** A message arrived on the live channel (yours from another tab, or theirs). */
function onMessage(m: Msg) {
  const mine = m.sender_id === me()
  if (!mine) {
    useChat.setState((s) => ({ typing: typingAfter(s.typing, { type: 'message', connId: m.connection_id }) }))
    queueAck('delivered', [m.id])
  }
  merge(m.connection_id, [m])
  useConnect.getState().messageArrived(m, mine)
}

function onReceipt(p: { connection_id?: string; receipts?: Receipt[] }) {
  if (Array.isArray(p.receipts)) setReceipts(p.receipts)
}

function onTyping(p: { connection_id?: string; from?: string; ttl?: number }) {
  if (!p.connection_id || p.from === me()) return
  const connId = p.connection_id
  useChat.setState((s) => ({ typing: typingAfter(s.typing, { type: 'typing', connId, now: Date.now(), ttl: p.ttl }) }))
}

let channel: RealtimeChannel | null = null
let channelUid: string | null = null

/** Listen on your own private channel while you're a member; no-op if already listening. */
export async function startChat() {
  const uid = useDirectory.getState().userId
  const member = useDirectory.getState().me?.status === 'approved'
  if (!supabase || !uid || !member) return stopChat()
  if (channel && channelUid === uid) return
  stopChat()
  channelUid = uid
  // private channels check RLS on realtime.messages with your login
  await supabase.realtime.setAuth()
  if (channelUid !== uid) return
  channel = supabase
    .channel(`user:${uid}`, { config: { private: true } })
    .on('broadcast', { event: 'message' }, ({ payload }) => onMessage(payload as Msg))
    .on('broadcast', { event: 'receipt' }, ({ payload }) => onReceipt(payload))
    .on('broadcast', { event: 'typing' }, ({ payload }) => onTyping(payload))
    .on('broadcast', { event: 'connections' }, () => void useConnect.getState().load())
    .subscribe((status) => {
      const live = status === 'SUBSCRIBED'
      useConnect.getState().setLive(live)
      useChat.setState({ live })
      // back after a drop: catch up on what was missed
      if (live) {
        void useConnect.getState().load()
        void catchUpChat().then(() => {
          const t = onScreenThread(viewNow())
          if (t) useConnect.getState().threadRead(t)
        })
      }
    })
}

export function stopChat() {
  if (channel) void supabase?.removeChannel(channel)
  channel = null
  channelUid = null
  useConnect.getState().setLive(false)
  useChat.setState({ ...EMPTY_STATE })
  early.clear()
  for (const k of ['delivered', 'seen'] as const) {
    ackQueue[k].clear()
    ackSent[k].clear()
  }
}

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  ;(window as unknown as { __chat?: typeof useChat }).__chat = useChat
}

/** Block: ends the match, deletes the chat for both, and neither of you can ask again. */
export async function blockMember(otherId: string) {
  if (!supabase) return false
  const { data, error } = await supabase.rpc('block_member', {
    p_other: otherId,
  })
  await useConnect.getState().ended()
  return !error && !!(data as { ok?: boolean } | null)?.ok
}

/** Report: the admins get a copy of the request and the last messages, then it blocks. */
export async function reportMember(connId: string, reason: string) {
  if (!supabase) return false
  const { data, error } = await supabase.rpc('report_member', {
    p_conn: connId,
    p_reason: reason.trim() || null,
  })
  await useConnect.getState().ended()
  return !error && !!(data as { ok?: boolean } | null)?.ok
}
