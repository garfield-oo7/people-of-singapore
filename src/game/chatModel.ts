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

const byTime = (a: Msg, b: Msg) => a.created_at.localeCompare(b.created_at)

/** Receipts only move forward: a time once known is kept, whichever copy arrives later. */
function withReceipt(m: Msg, r: { delivered_at?: string | null; seen_at?: string | null } | undefined): Msg {
  if (!r) return m
  const delivered_at = m.delivered_at ?? r.delivered_at ?? null
  const seen_at = m.seen_at ?? r.seen_at ?? null
  if (delivered_at === (m.delivered_at ?? null) && seen_at === (m.seen_at ?? null)) return m
  return { ...m, delivered_at, seen_at }
}

/**
 * Merges messages into a thread, in any order and any number of times: one copy per id, the confirmed
 * copy of a message sent from here replaces its pending one, receipts never go backwards, and receipts that
 * arrived before their message (`early`) are applied. Oldest first.
 */
export function mergeThread(list: Msg[], incoming: Msg[], early?: ReadonlyMap<string, Receipt>): Msg[] {
  let next = list
  for (const m of incoming) {
    const at = next.findIndex((x) => x.id === m.id)
    if (at >= 0) {
      const merged = withReceipt(m, next[at])
      next = next.map((x, i) => (i === at ? merged : x))
      continue
    }
    const tmp = next.findIndex((x) => x.pending && x.sender_id === m.sender_id && x.body === m.body)
    next = tmp >= 0 ? next.map((x, i) => (i === tmp ? m : x)) : [...next, m]
  }
  if (early?.size) next = next.map((m) => withReceipt(m, early.get(m.id)))
  return [...next].sort(byTime)
}

/** Applies receipts to a thread; the ones whose message isn't here yet come back in `early`. */
export function applyReceipts(list: Msg[], receipts: Receipt[]): { list: Msg[]; early: Receipt[] } {
  const byId = new Map(receipts.map((r) => [r.id, r]))
  const next = list.map((m) => withReceipt(m, byId.get(m.id)))
  const have = new Set(list.map((m) => m.id))
  return { list: next, early: receipts.filter((r) => !have.has(r.id)) }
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
  for (const m of inbox) if (next[m.connection_id]) next[m.connection_id] = mergeThread(next[m.connection_id], [m], early)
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

export type View = {
  /** the Connections tray is open */
  open: boolean
  /** the browser tab is visible */
  visible: boolean
  /** the chat open in the tray */
  threadId: string | null
}

/** The chat you're looking at right now, if any. */
export const onScreenThread = (v: View): string | null => (v.open && v.visible ? v.threadId : null)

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

export type TypingEvent =
  | { type: 'typing'; connId: string; now: number; ttl?: number }
  /** a message from them ends their typing */
  | { type: 'message'; connId: string }

/** chat id → when "typing…" expires (ms). */
export function typingAfter(state: Record<string, number>, e: TypingEvent): Record<string, number> {
  if (e.type === 'typing') {
    const ms = e.ttl && e.ttl > 0 ? Math.min(e.ttl, 10) * 1000 : TYPING_MS
    return { ...state, [e.connId]: e.now + ms }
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
