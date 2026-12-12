import { create } from 'zustand'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { useConnect, viewNow } from './connect'
import { perfHooks } from './device'
import { directorySessionVersion, useDirectory } from './people/directory'
import { useGame } from './store'
import {
  ACK_MAX,
  TYPING_EVERY_MS,
  applyReceipts,
  catchUp,
  chunks,
  inOrder,
  everyAtMost,
  mergeThread,
  onScreenThread,
  stashEarly,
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
/** Catch-up reads the inbox (200 at a time) at most this many times in a row. */
const INBOX_PAGES = 25
/** After a reconnect, refresh the ticks of at most this many of your older messages. */
const RECEIPTS_MAX = 1000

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
/** chat id → when their latest message to you was created (server time): typing from before it is stale */
const lastFrom = new Map<string, string>()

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

type AckKind = 'delivered' | 'seen'
const ackQueue = { delivered: new Set<string>(), seen: new Set<string>() }
/** asked for, or acknowledged: never ask twice */
const ackSent = { delivered: new Set<string>(), seen: new Set<string>() }
let ackTimer: ReturnType<typeof setTimeout> | null = null
/** a request failed: the next flush waits this long, doubling to a minute while they keep failing */
let ackBackoff = 0

function queueAck(kind: AckKind, ids: string[]) {
  const fresh = ids.filter((id) => !ackSent[kind].has(id))
  if (!fresh.length) return
  for (const id of fresh) ackQueue[kind].add(id)
  ackTimer ??= setTimeout(flushAcks, Math.max(250, ackBackoff))
}

/**
 * Sends acknowledgements in requests the server takes (at most 200 ids each), one after another. A request that
 * fails gives its ids back, so a later flush retries just those; the rest stay acknowledged. Returns the ids that
 * failed.
 */
async function sendAcks(kind: AckKind, ids: string[]): Promise<string[]> {
  if (!supabase || !ids.length) return []
  const owner = directorySessionVersion()
  for (const id of ids) ackSent[kind].add(id)
  const failed: string[] = []
  for (const part of chunks(ids, ACK_MAX)) {
    const { data, error } = await supabase.rpc('ack_messages', { p_ids: part, p_kind: kind }).then(undefined, (e: unknown) => ({ data: null, error: e }))
    if (owner !== directorySessionVersion()) return []
    if (error || !(data as { ok?: boolean } | null)?.ok) {
      for (const id of part) ackSent[kind].delete(id)
      failed.push(...part)
      continue
    }
    // seen here too, so this client doesn't count them again
    if (kind === 'seen') {
      const at = new Date().toISOString()
      setReceipts(part.map((id) => ({ id, delivered_at: at, seen_at: at })))
    }
  }
  return failed
}

async function flushAcks() {
  ackTimer = null
  if (!supabase) return
  const owner = directorySessionVersion()
  // seen is decided again now: the tab may have been hidden, the chat closed or covered, since it was on screen
  const view = viewNow()
  const seen = [...ackQueue.seen].filter((id) => {
    const m = findMsg(id)
    return m && toMarkSeen(view, m.connection_id, new Set([id]), [m], me()).length > 0
  })
  const delivered = [...ackQueue.delivered].filter((id) => !seen.includes(id))
  ackQueue.seen.clear()
  ackQueue.delivered.clear()
  const [seenFailed, deliveredFailed] = await Promise.all([sendAcks('seen', seen), sendAcks('delivered', delivered)])
  if (owner !== directorySessionVersion()) return
  if (!seenFailed.length && !deliveredFailed.length) {
    ackBackoff = 0
    return
  }
  // retry the failed requests on their own, later (seen is checked again then)
  ackBackoff = Math.min(Math.max(ackBackoff * 2, 2000), 60_000)
  queueAck('seen', seenFailed)
  queueAck('delivered', deliveredFailed)
}

function findMsg(id: string): Msg | undefined {
  for (const list of Object.values(useChat.getState().threads)) {
    const m = list.find((x) => x.id === id)
    if (m) return m
  }
}

/** Receipts for messages in any loaded thread; the rest wait in `early` for their message. Threads they don't
 * change keep their list, so an open chat isn't redrawn for a receipt about another one. */
function setReceipts(receipts: Receipt[]) {
  useChat.setState((s) => {
    let left = receipts
    let threads: Record<string, Msg[]> | null = null
    for (const [id, list] of Object.entries(s.threads)) {
      if (!left.length) break
      const r = applyReceipts(list, left)
      if (r.list !== list) (threads ??= { ...s.threads })[id] = r.list
      left = r.early
    }
    // a later Delivered never wipes an earlier Seen; the oldest go when a receipt's message never loads
    stashEarly(early, left)
    return threads ? { threads } : s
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
  const owner = directorySessionVersion()
  const { data, error } = await supabase.rpc('thread_messages', {
    p_conn: connId,
    p_limit: PAGE,
  })
  if (owner !== directorySessionVersion()) return false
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
  const owner = directorySessionVersion()
  useConnect.getState().showThread(connId)
  if (await fetchThread(connId) && owner === directorySessionVersion()) useConnect.getState().threadRead(connId)
}

/** Scrolling up: the page before the oldest loaded message. */
export async function loadOlder(connId: string) {
  const list = useChat.getState().threads[connId]
  const oldest = list?.find((m) => !m.pending && !m.failed)
  if (!supabase || !oldest || !useChat.getState().more[connId]) return
  const owner = directorySessionVersion()
  const { data, error } = await supabase.rpc('thread_messages', {
    p_conn: connId,
    p_before: oldest.created_at,
    p_limit: PAGE,
  })
  if (error || owner !== directorySessionVersion()) return
  const older = (data ?? []) as Msg[]
  merge(connId, older)
  useChat.setState((s) => ({ more: { ...s.more, [connId]: older.length === PAGE } }))
  queueAck('delivered', undelivered(older, me()))
}

/**
 * Catch-up, after the live channel comes back and every minute (Session.tsx): messages to you this client
 * never acknowledged, and the open chat's messages with their latest ticks. Opens nothing, marks nothing seen.
 * The inbox comes 200 at a time; each page is acknowledged before the next is read, until it drains. `receipts`
 * (after a reconnect, and on every catch-up while the live channel is down): also refresh the ticks of your older
 * loaded messages, whose receipt broadcasts may have been missed.
 */
export async function catchUpChat({ receipts = false }: { receipts?: boolean } = {}) {
  if (!supabase || !me() || useDirectory.getState().me?.status !== 'approved') return
  const owner = directorySessionVersion()
  const open = useConnect.getState().threadId
  const refresh = open && open in useChat.getState().threads ? fetchThread(open) : null
  await drainInbox()
  await refresh
  if (owner !== directorySessionVersion()) return
  if (receipts || !useChat.getState().live) await refreshReceipts()
}

async function drainInbox() {
  const owner = directorySessionVersion()
  const asked = new Set<string>()
  for (let page = 0; page < INBOX_PAGES; page++) {
    const { data, error } = await supabase!.rpc('chat_inbox')
    if (error || owner !== directorySessionVersion()) return
    const inbox = (data ?? []) as Msg[]
    if (!inbox.length) return
    useChat.setState((s) => {
      const r = catchUp(s.threads, inbox, early)
      return r.threads === s.threads ? s : { threads: r.threads }
    })
    for (const m of inbox) if (m.sender_id !== me()) noteFrom(m)
    // acknowledged here, now: drop them from the queue so the flush doesn't send them again
    const fresh = inbox.map((m) => m.id).filter((id) => !asked.has(id))
    for (const id of fresh) {
      asked.add(id)
      ackQueue.delivered.delete(id)
    }
    // a page with nothing new means the acknowledgements aren't landing: stop and let the retry take over
    if (!fresh.length) return
    const failed = await sendAcks('delivered', fresh)
    if (owner !== directorySessionVersion()) return
    if (failed.length) {
      queueAck('delivered', failed)
      return
    }
    if (inbox.length < ACK_MAX) return
  }
}

/** Fresh receipts for your messages in the loaded threads that aren't seen yet, newest first, in batches of 200. */
async function refreshReceipts() {
  const uid = me()
  const owner = directorySessionVersion()
  let budget = RECEIPTS_MAX
  for (const [connId, list] of Object.entries(useChat.getState().threads)) {
    const ids = list
      .filter((m) => m.sender_id === uid && !m.pending && !m.failed && !m.seen_at)
      .map((m) => m.id)
      .reverse()
      .slice(0, budget)
    budget -= ids.length
    for (const part of chunks(ids, ACK_MAX)) {
      const { data, error } = await supabase!.rpc('message_receipts', { p_conn: connId, p_ids: part })
      if (owner !== directorySessionVersion()) return
      const r = data as { ok?: boolean; receipts?: Receipt[] } | null
      if (error || !r?.ok) break
      if (r.receipts?.length) setReceipts(r.receipts)
    }
    if (budget <= 0) return
  }
}

/** Their message: anything they typed before it is over. */
function noteFrom(m: Msg) {
  const had = lastFrom.get(m.connection_id)
  if (!had || Date.parse(m.created_at) > Date.parse(had)) lastFrom.set(m.connection_id, m.created_at)
}

/** Sends at once on screen, confirms with the server; a failure stays visible with a retry. */
export async function sendMessage(connId: string, raw: string, retryId?: string) {
  const uid = me()
  const body = raw.trim()
  if (!supabase || !uid || !body) return
  const owner = directorySessionVersion()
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

  const { data: auth } = await supabase.auth.getSession()
  if (owner !== directorySessionVersion()) return
  const session = auth.session
  // PostgREST resolves the client's default token at dispatch. Pin this write to the account that queued it.
  const { data, error } = session?.user.id === uid
    ? await supabase.rpc('send_message', { p_conn: connId, p_body: body }).setHeader('Authorization', `Bearer ${session.access_token}`)
    : { data: null, error: true }
  if (owner !== directorySessionVersion()) return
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
    // sorted again: the server's time can place the confirmed copy before messages that landed while it was sending
    const next = inOrder(mergeThread(swapped, [], early))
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
    noteFrom(m)
    useChat.setState((s) => ({ typing: typingAfter(s.typing, { type: 'message', connId: m.connection_id }) }))
    queueAck('delivered', [m.id])
  }
  merge(m.connection_id, [m])
  useConnect.getState().messageArrived(m, mine)
}

function onReceipt(p: { connection_id?: string; receipts?: Receipt[] }) {
  if (Array.isArray(p.receipts)) setReceipts(p.receipts)
}

function onTyping(p: { connection_id?: string; from?: string; ttl?: number; at?: string }) {
  if (!p.connection_id || p.from === me()) return
  const connId = p.connection_id
  const loaded = useChat.getState().threads[connId]?.findLast((m) => m.sender_id !== me() && !m.pending)
  const known = lastFrom.get(connId)
  const latest = loaded && (!known || Date.parse(loaded.created_at) > Date.parse(known)) ? loaded.created_at : known
  useChat.setState((s) => {
    const typing = typingAfter(s.typing, { type: 'typing', connId, now: Date.now(), ttl: p.ttl, at: p.at, lastFrom: latest })
    return typing === s.typing ? s : { typing }
  })
}

let channel: RealtimeChannel | null = null
let channelUid: string | null = null

/** Listen on your own private channel while you're a member; no-op if already listening. */
export async function startChat() {
  const uid = useDirectory.getState().userId
  const member = useDirectory.getState().me?.status === 'approved'
  if (!supabase || !uid || !member) return stopChat()
  if (channelUid === uid) return
  stopChat()
  channelUid = uid
  const owner = directorySessionVersion()
  // private channels check RLS on realtime.messages with your login
  try {
    await supabase.realtime.setAuth()
  } catch {
    if (channelUid === uid && owner === directorySessionVersion()) channelUid = null
    return
  }
  if (channelUid !== uid || owner !== directorySessionVersion()) return
  const next = supabase.channel(`user:${uid}`, { config: { private: true } })
  channel = next
  const active = () => channel === next && owner === directorySessionVersion()
  next
    .on('broadcast', { event: 'message' }, ({ payload }) => { if (active()) onMessage(payload as Msg) })
    .on('broadcast', { event: 'receipt' }, ({ payload }) => { if (active()) onReceipt(payload) })
    .on('broadcast', { event: 'typing' }, ({ payload }) => { if (active()) onTyping(payload) })
    .on('broadcast', { event: 'connections' }, () => { if (active()) void useConnect.getState().load() })
    .subscribe((status) => {
      if (!active()) return
      const live = status === 'SUBSCRIBED'
      useConnect.getState().setLive(live)
      useChat.setState({ live })
      // back after a drop: catch up on what was missed
      if (live) {
        void useConnect.getState().load()
        void catchUpChat({ receipts: true }).then(() => {
          if (!active()) return
          const t = onScreenThread(viewNow())
          if (t) useConnect.getState().threadRead(t)
        })
      }
    })
}

export function stopChat() {
  const previous = channel
  channel = null
  channelUid = null
  if (previous) void supabase?.removeChannel(previous)
  useConnect.getState().setLive(false)
  useChat.setState({ ...EMPTY_STATE })
  early.clear()
  lastFrom.clear()
  if (ackTimer) clearTimeout(ackTimer)
  ackTimer = null
  ackBackoff = 0
  for (const k of ['delivered', 'seen'] as const) {
    ackQueue[k].clear()
    ackSent[k].clear()
  }
}

// for scripted proofs (scripts/chat-proof.mjs): in `next dev`, and with ?perf on localhost in a production build
if (perfHooks && typeof window !== 'undefined') {
  Object.assign(window, { __chat: useChat, __chatGame: useGame })
}

/** Block: ends the match, deletes the chat for both, and neither of you can ask again. */
export async function blockMember(otherId: string) {
  if (!supabase) return false
  const owner = directorySessionVersion()
  const { data, error } = await supabase.rpc('block_member', {
    p_other: otherId,
  })
  if (owner !== directorySessionVersion()) return false
  await useConnect.getState().ended()
  return !error && !!(data as { ok?: boolean } | null)?.ok
}

/** Report: the admins get a copy of the request and the last messages, then it blocks. */
export async function reportMember(connId: string, reason: string): Promise<'ok' | 'limit' | 'failed'> {
  if (!supabase) return 'failed'
  const owner = directorySessionVersion()
  const { data, error } = await supabase.rpc('report_member', {
    p_conn: connId,
    p_reason: reason.trim() || null,
  })
  if (owner !== directorySessionVersion()) return 'failed'
  const r = data as { ok?: boolean; state?: string } | null
  const result = !error && r?.ok ? 'ok' : r?.state === 'limit' ? 'limit' : 'failed'
  // only a report that went through also blocked them: otherwise the chat stays as it was
  if (result === 'ok') await useConnect.getState().ended()
  return result
}
