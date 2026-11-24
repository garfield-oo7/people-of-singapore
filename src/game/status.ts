import { useEffect, useReducer } from 'react'
import { create } from 'zustand'
import { supabase } from '@/lib/supabase'
import { refreshDirectory, rowStatus, useDirectory } from './people/directory'

// YOUR GOAL (CLAUDE.md Phase 5F, called "status" there): what you're looking for, a short line + an emoji above
// your head, so the right people walk over. Members' goals live on their profile (note_* columns,
// migrations/20261007000000_status.sql), so everyone sees them; one chosen in signup is copied there on approval or
// invite (migrations/20261125000100_goal.sql). Without an account (?statuspreview) it stays in this browser.

export const STATUS_MAX = 100

export type Status = {
  text: string
  emoji: string
  /** ms since epoch; null = don't clear */
  expiresAt: number | null
}

export type ClearAfter = 'never' | '1h' | '4h' | 'today' | 'week' | 'custom'

export const CLEAR_OPTIONS: { id: ClearAfter; label: string }[] = [
  { id: 'never', label: 'UNTIL I CHANGE IT' },
  { id: '1h', label: 'FOR 1 HOUR' },
  { id: '4h', label: 'FOR 4 HOURS' },
  { id: 'today', label: 'UNTIL TONIGHT' },
  { id: 'week', label: 'THIS WEEK' },
  { id: 'custom', label: 'UNTIL A DATE…' },
]

/** The seven goals offered in signup and in the editor. A tap fills both the emoji and the text; nothing is picked for you. */
export const SUGGESTIONS: { emoji: string; text: string }[] = [
  { emoji: '🤝', text: 'Looking for a co-founder' },
  { emoji: '🚀', text: 'Looking for my next opportunity' },
  { emoji: '💼', text: 'Hiring — ask me about it' },
  { emoji: '🧪', text: 'Looking for early users' },
  { emoji: '🛠️', text: 'Want feedback on what I’m building' },
  { emoji: '🎨', text: 'Want to meet fellow designers' },
  { emoji: '☕', text: 'Anyone up for kopi?' },
]

/** The goal a signup answer becomes: the suggestion's emoji when the text is one of them, none otherwise. */
export function goalFrom(text: string): { note_text: string; note_emoji: string | null } | null {
  const t = text.trim().slice(0, STATUS_MAX)
  if (!t) return null
  return { note_text: t, note_emoji: SUGGESTIONS.find((s) => s.text === t)?.emoji ?? null }
}

/** Quick picks for desktop. Any emoji can also be typed or pasted into the slot. */
export const EMOJI_GRID = [
  '☕', '👋', '🙋', '👀', '💬', '🤝', '🎧', '🧠',
  '💼', '🚀', '🛠️', '🧪', '🎨', '✏️', '📐', '💡',
  '📚', '🎤', '🎉', '🔥', '✨', '🌱', '🌴', '🏏',
  '🍛', '🥤', '🛵', '🏃', '😴', '🤒', '✈️', '🏠',
]

/** When a "clear after" choice ends, from now. */
export function expiryFor(c: ClearAfter, custom: string, now = new Date()): number | null {
  const t = now.getTime()
  if (c === '1h') return t + 3600_000
  if (c === '4h') return t + 4 * 3600_000
  if (c === 'today') {
    const end = new Date(now)
    end.setHours(23, 59, 59, 999)
    return end.getTime()
  }
  if (c === 'week') {
    // end of Sunday
    const end = new Date(now)
    end.setDate(end.getDate() + ((7 - end.getDay()) % 7))
    end.setHours(23, 59, 59, 999)
    return end.getTime()
  }
  if (c === 'custom') {
    const v = custom ? new Date(custom).getTime() : NaN
    return Number.isFinite(v) ? v : null
  }
  return null
}

/** A custom "keep it until" with no date, or one already past: the editor won't save it, by button or by Enter. */
export function customExpiryBad(c: ClearAfter, custom: string, now = new Date()): boolean {
  if (c !== 'custom') return false
  const end = expiryFor(c, custom, now)
  return end === null || end <= now.getTime()
}

/** A goal worth showing: has something in it and hasn't run out. */
export function activeStatus(s: Status | null | undefined, now = Date.now()): Status | null {
  if (!s) return null
  if (!s.text.trim() && !s.emoji.trim()) return null
  if (s.expiresAt !== null && s.expiresAt <= now) return null
  return s
}

/** Longest wait between looks at a timed goal (a sleeping laptop can hold a long timer past its time). */
const EXPIRY_RECHECK_MS = 30_000

/**
 * Render again when a goal with this end runs out, so a goal leaves the screen while you stand still. Read the goal
 * through activeStatus() in the same render. Your tag and the ADD YOUR GOAL nudge both use it, so they turn together.
 */
export function useExpiryTick(expiresAt: number | null | undefined) {
  const [n, tick] = useReducer((x: number) => x + 1, 0)
  useEffect(() => {
    if (expiresAt == null) return
    const left = expiresAt - Date.now()
    if (left < 0) return
    const id = setTimeout(tick, Math.min(left + 1, EXPIRY_RECHECK_MS))
    return () => clearTimeout(id)
  }, [expiresAt, n])
}

/** "until 6:30 PM" · "until Sun" · "" */
export function untilLabel(expiresAt: number | null, now = new Date()): string {
  if (expiresAt === null) return ''
  const d = new Date(expiresAt)
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return `until ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  const days = (expiresAt - now.getTime()) / 86400_000
  if (days < 7) return `until ${d.toLocaleDateString([], { weekday: 'short' })}`
  return `until ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`
}

const KEY = 'dob.status'

function load(): Status | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Status) : null
  } catch {
    return null
  }
}

type Result = { ok: boolean; error?: string }

type MyStatus = {
  /** Saved status (may have expired — read it through activeStatus). */
  status: Status | null
  /** What the editor shows right now; your bubble previews it live. */
  draft: Status | null
  saving: boolean
  /** The goal the server has accepted for you. `status` runs ahead of it while a save is out. */
  confirmed: Status | null
  save: (s: Status) => Promise<Result>
  clear: () => Promise<Result>
  setDraft: (s: Status | null) => void
}

/** Signed in with a profile → the goal is stored on it. */
const onProfile = () => !!(supabase && useDirectory.getState().me)

async function store(status: Status | null): Promise<Result> {
  if (!onProfile()) {
    try {
      if (status) localStorage.setItem(KEY, JSON.stringify(status))
      else localStorage.removeItem(KEY)
    } catch {
      // non-critical
    }
    return { ok: true }
  }
  const { error } = await supabase!
    .from('profiles')
    .update({
      note_text: status?.text || null,
      note_emoji: status?.emoji || null,
      note_expires_at: status?.expiresAt ? new Date(status.expiresAt).toISOString() : null,
    })
    .eq('id', useDirectory.getState().me!.id)
  if (error) {
    const msg = error.code === 'PGRST204' || error.code === '42703' ? 'Goals aren’t set up on the server yet.' : error.message
    return { ok: false, error: msg }
  }
  await refreshDirectory({ afterWrite: true })
  return { ok: true }
}

const initial = typeof window === 'undefined' ? null : load()
const meId = () => useDirectory.getState().me?.id ?? null

export const useMyStatus = create<MyStatus>((set, get) => {
  /** Show `status` straight away; once the server takes it, it is confirmed. A failed save puts back what was there. */
  const write = async (status: Status | null) => {
    const before = get().status
    const who = meId()
    set({ status, draft: null, saving: true })
    const r = await store(status)
    if (!r.ok) set({ status: before, saving: false })
    else if (meId() === who) set({ confirmed: status, saving: false })
    else {
      // you signed out or in as someone else while it saved: yours is what the directory now says
      const me = useDirectory.getState().me
      const theirs = me ? (rowStatus(me) ?? null) : null
      set({ status: theirs, confirmed: theirs, saving: false })
    }
    return r
  }
  return {
    status: initial,
    draft: null,
    saving: false,
    confirmed: initial,
    save: (s) => write(activeStatus({ ...s, text: s.text.trim().slice(0, STATUS_MAX), emoji: s.emoji.trim() })),
    clear: () => write(null),
    setDraft: (draft) => set({ draft }),
  }
})

// Members: your goal comes from your profile (any device). Follow it as it loads/refreshes.
useDirectory.subscribe((d, prev) => {
  if (!d.me || d.me === prev.me || useMyStatus.getState().saving) return
  const status = rowStatus(d.me) ?? null
  useMyStatus.setState({ status, confirmed: status })
})

/** Keep only the first emoji (grapheme) of whatever was typed or pasted into the slot. */
export function firstEmoji(v: string): string {
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
  const parts = seg ? [...seg.segment(v)].map((x) => x.segment) : Array.from(v)
  return parts.find((p) => /\p{Extended_Pictographic}/u.test(p)) ?? ''
}
