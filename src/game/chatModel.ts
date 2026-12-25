// CHAT, the rules (parity U6): how a thread's messages merge, what tick each of yours shows, day
// separators, typing expiry, and which messages count as seen. Plain functions, no Supabase or stores:
// tested in chatModel.test.ts. chat.ts owns the state and the server calls; hud/Chat.tsx draws it.
// The server side is supabase/migrations/20261125000200_chat_receipts.sql.

export type Msg = {
  id: string
  connection_id: string
  sender_id: string
  body: string
  created_at: string
  /** the recipient's client received it */
  delivered_at?: string | null
  /** the recipient had it on screen, in the open thread, with the tab visible */
  seen_at?: string | null
  /** sent from this tab, not confirmed yet */
  pending?: boolean
  /** couldn't be sent: why */
  failed?: string
}

/** One message's receipts, as the 'receipt' broadcast carries them. */
export type Receipt = { id: string; delivered_at: string | null; seen_at: string | null }

export type Tick = 'sending' | 'sent' | 'delivered' | 'seen' | 'failed'

/** The city's clock: day separators and "seen" times read in Singapore time. */
export const CITY_TZ = 'Asia/Singapore'
/** How long "typing…" stays up after the last typing event. */
export const TYPING_MS = 6000
/** Send at most one typing event this often while you type (the server allows one per 2 s). */
export const TYPING_EVERY_MS = 3000
/** The server takes at most this many ids per acknowledgement or receipt request. */
export const ACK_MAX = 200
/** Receipts kept for messages not loaded yet; the oldest go first. */
export const EARLY_MAX = 500

const byTime = (a: Msg, b: Msg) => a.created_at.localeCompare(b.created_at)
/** A thread oldest first (a new array). */
export const inOrder = (list: Msg[]) => [...list].sort(byTime)

/** Receipts only move forward: a time once known is kept, whichever copy arrives later. */
function withReceipt(m: Msg, r: { delivered_at?: string | null; seen_at?: string | null } | undefined): Msg {
  if (!r) return m
  const delivered_at = m.delivered_at ?? r.delivered_at ?? null
  const seen_at = m.seen_at ?? r.seen_at ?? null
  if (delivered_at === (m.delivered_at ?? null) && seen_at === (m.seen_at ?? null)) return m
  return { ...m, delivered_at, seen_at }
}

const sameMsg = (a: Msg, b: Msg) =>
  a.id === b.id &&
  a.body === b.body &&
  a.sender_id === b.sender_id &&
  a.connection_id === b.connection_id &&
  a.created_at === b.created_at &&
  (a.delivered_at ?? null) === (b.delivered_at ?? null) &&
  (a.seen_at ?? null) === (b.seen_at ?? null) &&
  !!a.pending === !!b.pending &&
  a.failed === b.failed

/**
 * Merges messages into a thread, in any order and any number of times: one copy per id, the confirmed
 * copy of a message sent from here replaces its pending one, receipts never go backwards, and receipts that
 * arrived before their message (`early`) are applied. Oldest first. When nothing changes it returns `list`
 * itself, so a refresh that brings nothing new doesn't redraw the chat.
 */
export function mergeThread(list: Msg[], incoming: Msg[], early?: ReadonlyMap<string, Receipt>): Msg[] {
  let next = list
  for (const m of incoming) {
    const at = next.findIndex((x) => x.id === m.id)
    if (at >= 0) {
      const merged = withReceipt(m, next[at])
      if (sameMsg(merged, next[at])) continue
      next = next.map((x, i) => (i === at ? merged : x))
      continue
    }
    const tmp = next.findIndex((x) => x.pending && x.sender_id === m.sender_id && x.body === m.body)
    next = tmp >= 0 ? next.map((x, i) => (i === tmp ? m : x)) : [...next, m]
  }
  if (early?.size) {
    const withEarly = next.map((m) => withReceipt(m, early.get(m.id)))
    if (withEarly.some((m, i) => m !== next[i])) next = withEarly
  }
  return next === list ? list : [...next].sort(byTime)
}

/**
 * Applies receipts to a thread; the ones whose message isn't here yet come back in `early`. The same `list`
 * comes back when no receipt changed it.
 */
export function applyReceipts(list: Msg[], receipts: Receipt[]): { list: Msg[]; early: Receipt[] } {
  const byId = new Map(receipts.map((r) => [r.id, r]))
  const next = list.map((m) => withReceipt(m, byId.get(m.id)))
  const have = new Set(list.map((m) => m.id))
  return { list: next.some((m, i) => m !== list[i]) ? next : list, early: receipts.filter((r) => !have.has(r.id)) }
}

/**
 * Keeps receipts that arrived before their message, merged field by field: a later Delivered (seen_at null)
 * never wipes an earlier Seen for the same message. Holds at most `max`, dropping the oldest.
 */
export function stashEarly(early: Map<string, Receipt>, receipts: Receipt[], max = EARLY_MAX) {
  for (const r of receipts) {
    const had = early.get(r.id)
    early.delete(r.id)
    early.set(r.id, {
      id: r.id,
      delivered_at: had?.delivered_at ?? r.delivered_at ?? null,
      seen_at: had?.seen_at ?? r.seen_at ?? null,
    })
  }
  while (early.size > max) early.delete(early.keys().next().value!)
}

/** Splits ids into requests the server accepts (at most ACK_MAX each). */
export function chunks<T>(ids: T[], size = ACK_MAX): T[][] {
  const out: T[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}

/** Their confirmed messages your client hasn't acknowledged as received. */
export const undelivered = (list: Msg[], me: string) =>
  list.filter((m) => m.sender_id !== me && !m.pending && !m.failed && !m.delivered_at).map((m) => m.id)

/**
 * Catch-up after a reconnect: what the server says you never acknowledged. It merges into the threads
 * already loaded (others stay unloaded) and all of it is now delivered.
 */
export function catchUp(
  threads: Record<string, Msg[]>,
  inbox: Msg[],
  early?: ReadonlyMap<string, Receipt>,
): { threads: Record<string, Msg[]>; deliver: string[] } {
  const next = { ...threads }
  const groups = new Map<string, Msg[]>()
  for (const m of inbox) {
    const id = m.connection_id
    if (!next[id]) continue
    const group = groups.get(id)
    if (group) group.push(m)
    else groups.set(id, [m])
  }

  for (const [id, group] of groups) {
    // Only plain inserts can skip the intermediate sorts without changing echo or receipt matching.
    if (group.length > 1 && !early?.size) {
      const combined = next[id].concat(group)
      if (!combined.some((m) => m.pending) && new Set(combined.map((m) => m.id)).size === combined.length) {
        next[id] = combined.sort(byTime)
        continue
      }
    }
    for (const m of group) next[id] = mergeThread(next[id], [m], early)
  }
  return { threads: next, deliver: inbox.map((m) => m.id) }
}

export function tickOf(m: Msg): Tick {
  if (m.failed) return 'failed'
  if (m.pending) return 'sending'
  if (m.seen_at) return 'seen'
  if (m.delivered_at) return 'delivered'
  return 'sent'
}

// ---------------------------------------------------------------------------
// seen: only what you actually looked at
// ---------------------------------------------------------------------------

/** Something drawn over the Connections tray, or taking the screen from it. */
export type Cover = 'elsewhere' | 'travel' | 'portal' | 'search' | 'pause' | 'card' | 'map'

export type View = {
  /** the Connections tray is open */
  open: boolean
  /** the browser tab is visible */
  visible: boolean
  /** the chat open in the tray */
  threadId: string | null
  /** what has the screen instead of the tray, if anything */
  cover?: Cover | null
}

/** What, if anything, has the screen instead of the tray: the Playing Elsewhere card, the district warp, the portal
 * picker, search, pause, a profile card or the city map. */
export function coverOf(s: {
  /** this tab was replaced by another tab or device: the Playing Elsewhere card covers everything */
  elsewhere?: boolean
  travel: unknown
  portalOpen: boolean
  searchOpen: boolean
  paused: boolean
  openId: string | null
  mapOpen: boolean
}): Cover | null {
  if (s.elsewhere) return 'elsewhere'
  if (s.travel) return 'travel'
  if (s.portalOpen) return 'portal'
  if (s.searchOpen) return 'search'
  if (s.paused) return 'pause'
  if (s.openId) return 'card'
  if (s.mapOpen) return 'map'
  return null
}

/** The chat you're looking at right now, if any: the tray open with nothing over it, in a visible tab. */
export const onScreenThread = (v: View): string | null => (v.open && v.visible && !v.cover ? v.threadId : null)

/**
 * The messages to mark seen: theirs, confirmed, not seen yet, and on screen (`visibleIds`) in the chat
 * you're looking at. A closed tray, a hidden tab, another chat, or a message scrolled away gives none.
 */
export function toMarkSeen(view: View, connId: string, visibleIds: ReadonlySet<string>, list: Msg[], me: string): string[] {
  if (onScreenThread(view) !== connId) return []
  return list.filter((m) => visibleIds.has(m.id) && m.sender_id !== me && !m.pending && !m.failed && !m.seen_at).map((m) => m.id)
}

// ---------------------------------------------------------------------------
// typing
// ---------------------------------------------------------------------------

/** Past this gap between the server's clock and this device's, the server time can't judge expiry. */
const CLOCKS_DISAGREE_MS = 60_000

export type TypingEvent =
  /**
   * `at`: the server's time when they typed. `lastFrom`: when their latest message here was created (server time);
   * a typing event from before it is stale, since that message ended it.
   */
  | { type: 'typing'; connId: string; now: number; ttl?: number; at?: string | null; lastFrom?: string | null }
  /** a message from them ends their typing */
  | { type: 'message'; connId: string }

/**
 * chat id → when "typing…" expires (ms). A late event counts only for what is left of its time to live, and one
 * that predates their latest message counts not at all. When the device clock and the server's disagree by more
 * than a minute, expiry falls back to the arrival time.
 */
export function typingAfter(state: Record<string, number>, e: TypingEvent): Record<string, number> {
  if (e.type === 'typing') {
    const ms = e.ttl && e.ttl > 0 ? Math.min(e.ttl, 10) * 1000 : TYPING_MS
    const at = e.at ? Date.parse(e.at) : NaN
    if (Number.isFinite(at) && e.lastFrom && at <= Date.parse(e.lastFrom)) return state
    const sent = Number.isFinite(at) && Math.abs(e.now - at) <= CLOCKS_DISAGREE_MS ? Math.min(at, e.now) : e.now
    const until = sent + ms
    if (until <= e.now) return state
    return { ...state, [e.connId]: Math.max(state[e.connId] ?? 0, until) }
  }
  if (!(e.connId in state)) return state
  const next = { ...state }
  delete next[e.connId]
  return next
}

export const isTyping = (until: number | undefined, now: number) => !!until && until > now

/** Calls `fn(key)` at most once per `ms` for each key. */
export function everyAtMost(ms: number, fn: (key: string) => void, clock: () => number = Date.now) {
  const last = new Map<string, number>()
  return (key: string) => {
    const now = clock()
    if (now - (last.get(key) ?? -Infinity) < ms) return
    last.set(key, now)
    fn(key)
  }
}

// ---------------------------------------------------------------------------
// what the thread shows
// ---------------------------------------------------------------------------

const formats = new Map<string, Intl.DateTimeFormat>()
function fmt(locale: string, tz: string, o: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${tz}|${JSON.stringify(o)}`
  let f = formats.get(key)
  if (!f) formats.set(key, (f = new Intl.DateTimeFormat(locale, { timeZone: tz, ...o })))
  return f
}

/** The calendar day in the city, YYYY-MM-DD: messages on different days get a separator between them. */
export const dayKey = (at: string | number, tz = CITY_TZ) =>
  fmt('en-CA', tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(typeof at === 'string' ? Date.parse(at) : at)

/** TODAY, YESTERDAY, a weekday this week, else the date (with the year when it isn't this year). */
export function dayLabel(at: string, now: number, tz = CITY_TZ): string {
  const day = dayKey(at, tz)
  const today = dayKey(now, tz)
  const ago = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000)
  if (ago === 0) return 'TODAY'
  if (ago === 1) return 'YESTERDAY'
  const o: Intl.DateTimeFormatOptions =
    ago > 1 && ago < 7 ? { weekday: 'long' } : day.slice(0, 4) !== today.slice(0, 4) ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }
  return fmt('en-GB', tz, o).format(Date.parse(at)).toUpperCase()
}

/** Under your last message once they've seen it: SEEN JUST NOW, 5M AGO, 3:40 PM, YESTERDAY, 12 NOV. */
export function seenLabel(seenAt: string, now: number, tz = CITY_TZ): string {
  const at = Date.parse(seenAt)
  const mins = Math.floor((now - at) / 60_000)
  if (mins < 1) return 'SEEN JUST NOW'
  if (mins < 60) return `SEEN ${mins}M AGO`
  const day = dayLabel(seenAt, now, tz)
  if (day === 'TODAY') return `SEEN ${fmt('en-US', tz, { hour: 'numeric', minute: '2-digit' }).format(at).toUpperCase()}`
  if (day === 'YESTERDAY') return 'SEEN YESTERDAY'
  return `SEEN ${fmt('en-GB', tz, { day: 'numeric', month: 'short' }).format(at).toUpperCase()}`
}

/**
 * "↓ NEW MESSAGE": a message from them landed at the bottom while you were scrolled up to read.
 * `prevLastId` is the bottom message before this change (null on the first load, which never counts).
 */
export function wantsJump(prevLastId: string | null, list: Msg[], me: string, atBottom: boolean): boolean {
  const last = list[list.length - 1]
  return !atBottom && prevLastId !== null && !!last && last.id !== prevLastId && last.sender_id !== me
}
