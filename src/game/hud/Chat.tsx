'use client'

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { intentOf } from '@/lib/intents'
import { useConnect, type Conn } from '../connect'
import { MSG_MAX, blockMember, loadOlder, noteOnScreen, openThread, reportMember, sendMessage, sendTyping, useChat, type Msg } from '../chat'
import { dayKey, dayLabel, isTyping, seenLabel, tickOf, wantsJump, type Tick } from '../chatModel'
import { useMap } from '../map/state'
import { useNet } from '../net/useNet'
import { getPeople, useDirectory } from '../people/directory'
import { getCharacter } from '../characters/roster'
import { placeName } from '../districts/registry'
import { useGame } from '../store'
import { goTo } from '../travel/goTo'
import { isTouch } from '../device'
import './chat.css'

// CHAT (CLAUDE.md Phase 5G) — one thread per match, inside the Connections panel.
// design.md §10: ink panel; your lines are saffron slabs, theirs ink-soft; condensed caps for labels.
// Ticks, seen, typing, day separators and "↓ NEW MESSAGE" (parity U6): the rules are in chatModel.ts.

const EMPTY: Msg[] = []
/** A message counts as on screen when at least half of it (or half the list, for a long one) shows. */
const ON_SCREEN = 0.5

/** The boxes inside the tray that clip the list (its panel, the tray's scroll area): what of the list can show. */
function clipsOf(list: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = []
  for (let n = list.parentElement; n && n !== document.body && !n.classList.contains('cn-tray'); n = n.parentElement) {
    const st = getComputedStyle(n)
    if (st.overflowX !== 'visible' || st.overflowY !== 'visible') out.push(n)
  }
  return out
}

/**
 * Their messages actually on the screen. The part of the list its boxes in the tray let show must sit wholly
 * inside the window (so nothing counts while the tray slides in or is pushed off), and at least half of a message
 * (or half that part, for a message taller than it) must show there. Measured from the layout each time, so a long
 * message that creeps in counts once it fills half the list.
 */
function onScreenIds(list: HTMLElement, clips: HTMLElement[]): Set<string> {
  const ids = new Set<string>()
  const l = list.getBoundingClientRect()
  let { left, top, right, bottom } = l
  for (const c of clips) {
    const r = c.getBoundingClientRect()
    left = Math.max(left, r.left)
    top = Math.max(top, r.top)
    right = Math.min(right, r.right)
    bottom = Math.min(bottom, r.bottom)
  }
  if (right - left <= 0 || bottom - top <= 0) return ids
  if (left < -1 || top < -1 || right > window.innerWidth + 1 || bottom > window.innerHeight + 1) return ids
  list.querySelectorAll<HTMLElement>('[data-mid]').forEach((el) => {
    const r = el.getBoundingClientRect()
    const shown = Math.min(r.bottom, bottom) - Math.max(r.top, top)
    if (shown > 0 && shown >= Math.min(r.height, bottom - top) * ON_SCREEN) ids.add(el.dataset.mid!)
  })
  return ids
}

/** Messages from one person less than this far apart read as one run: one time, one tick. */
const RUN_MS = 5 * 60_000

const TICK_LABEL: Record<Exclude<Tick, 'failed'>, string> = { sending: 'Sending', sent: 'Sent', delivered: 'Delivered', seen: 'Seen' }

/** One check for sent, two for delivered, two in saffron for seen, a small clock while sending. */
function TickMark({ t }: { t: Tick }) {
  if (t === 'failed') return null
  return (
    <svg className={`ch-tick ch-tick--${t}`} viewBox="0 0 18 12" role="img" aria-label={TICK_LABEL[t]}>
      {t === 'sending' ? (
        <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="9" cy="6" r="4.6" />
          <path d="M9 3.6V6l1.7 1.2" />
        </g>
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d={t === 'sent' ? 'M4 6.4l2.8 2.8L13 3' : 'M1.5 6.4l2.8 2.8L10.5 3'} />
          {t !== 'sent' && <path d="M8.3 8.6l.6.6L15.5 3" />}
        </g>
      )}
    </svg>
  )
}

function clock(iso: string) {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return today ? t : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} · ${t}`
}

type Menu = null | 'menu' | 'block' | 'report' | 'unmatch'

/** Esc in an open thread closes its menu first (Connections asks before it steps back). */
let closeMenu: (() => boolean) | null = null
export const escInThread = () => closeMenu?.() ?? false

export function Thread({ c, onBack }: { c: Conn; onBack: () => void }) {
  const me = useDirectory((s) => s.me)
  const msgs = useChat((s) => s.threads[c.id] ?? EMPTY)
  const more = useChat((s) => !!s.more[c.id])
  const loaded = useChat((s) => c.id in s.threads)
  const failed = useChat((s) => !!s.failed[c.id])
  const typingUntil = useChat((s) => s.typing[c.id] ?? 0)
  const [now, setNow] = useState(() => Date.now())
  const [jump, setJump] = useState(false)
  const [draft, setDraft] = useState('')
  const [menu, setMenu] = useState<Menu>(null)
  const [reason, setReason] = useState('')
  const [working, setWorking] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const stick = useRef(true)
  const olderFrom = useRef<number | null>(null)
  const lastId = useRef<string | null>(null)
  /** measure what's on screen on the next frame */
  const remeasure = useRef<() => void>(() => {})
  const typing = isTyping(typingUntil, now)
  const myId = me?.id ?? ''
  const i = intentOf(c.intent)
  const first = c.other.name.split(' ')[0]
  const there = getPeople().some((x) => x.id === c.other.id)
  const accent = getCharacter(c.other.character).accent
  const asker = c.dir === 'out' ? (me?.name ?? 'You') : c.other.name

  // stay at the bottom as messages arrive (and while they type), unless you've scrolled up to read; keep your
  // place when older ones load
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    if (olderFrom.current !== null) {
      el.scrollTop = el.scrollHeight - olderFrom.current
      olderFrom.current = null
    } else if (stick.current) el.scrollTop = el.scrollHeight
  }, [msgs, typing])

  // their message landed while you were scrolled up: offer the jump
  useEffect(() => {
    if (wantsJump(lastId.current, msgs, myId, stick.current)) setJump(true)
    lastId.current = msgs.length ? msgs[msgs.length - 1].id : null
  }, [msgs, myId])

  // "typing…" goes when it expires; relative day labels and "seen 5m ago" move on with the clock
  useEffect(() => {
    const left = typingUntil - Date.now()
    if (left <= 0) return
    setNow(Date.now())
    const t = setTimeout(() => setNow(Date.now()), left + 20)
    return () => clearTimeout(t)
  }, [typingUntil])
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  // seen: their messages actually on screen, in this chat, with the tray open, nothing over it and the tab visible
  // (chat.ts checks the rest). The geometry is measured on a frame after anything that can move it: a scroll, the
  // tray sliding in (the list's own visibility, the animation's end), a resize, the tab coming back, the warp,
  // search, pause, a card or the map going away, and new messages (the effect below). One set of listeners per chat.
  useEffect(() => {
    const root = list.current
    if (!root) return
    let frame = 0
    const clips = clipsOf(root)
    const measure = () => {
      frame = 0
      noteOnScreen(c.id, onScreenIds(root, clips))
    }
    const soon = () => {
      frame ||= requestAnimationFrame(measure)
    }
    remeasure.current = soon
    const io = new IntersectionObserver(soon, { threshold: [0, 0.25, 0.5, 0.75, 0.99, 1] })
    io.observe(root)
    const ro = new ResizeObserver(soon)
    ro.observe(root)
    for (const el of clips) el.addEventListener('scroll', soon, { passive: true })
    root.addEventListener('scroll', soon, { passive: true })
    window.addEventListener('resize', soon)
    document.addEventListener('animationend', soon, true)
    document.addEventListener('transitionend', soon, true)
    document.addEventListener('visibilitychange', soon)
    const offGame = useGame.subscribe((g, was) => {
      if (g.travel !== was.travel || g.portalOpen !== was.portalOpen || g.searchOpen !== was.searchOpen || g.paused !== was.paused || g.openId !== was.openId || g.connectOpen !== was.connectOpen) soon()
    })
    const offMap = useMap.subscribe((m, was) => {
      if (m.open !== was.open) soon()
    })
    // the Playing Elsewhere card covers the tray; PLAY HERE lifts it
    const offNet = useNet.subscribe((n, was) => {
      if ((n.status === 'replaced') !== (was.status === 'replaced')) soon()
    })
    soon()
    return () => {
      cancelAnimationFrame(frame)
      remeasure.current = () => {}
      io.disconnect()
      ro.disconnect()
      root.removeEventListener('scroll', soon)
      for (const el of clips) el.removeEventListener('scroll', soon)
      window.removeEventListener('resize', soon)
      document.removeEventListener('animationend', soon, true)
      document.removeEventListener('transitionend', soon, true)
      document.removeEventListener('visibilitychange', soon)
      offGame()
      offMap()
      offNet()
    }
  }, [c.id])
  useEffect(() => remeasure.current(), [msgs])

  useEffect(() => {
    if (!isTouch) input.current?.focus()
  }, [])

  useEffect(() => {
    closeMenu = () => {
      if (!menu) return false
      setMenu(menu === 'menu' ? null : 'menu')
      return true
    }
    return () => {
      closeMenu = null
    }
  }, [menu])

  const onScroll = () => {
    const el = list.current
    if (!el) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
    if (stick.current) setJump(false)
    if (el.scrollTop < 40 && more && olderFrom.current === null) {
      olderFrom.current = el.scrollHeight
      void loadOlder(c.id).then(() => {
        // nothing came back: let the next scroll try again
        if (olderFrom.current !== null && list.current?.scrollHeight === olderFrom.current) olderFrom.current = null
      })
    }
  }

  const send = () => {
    const body = draft.trim()
    if (!body) return
    stick.current = true
    setJump(false)
    setDraft('')
    void sendMessage(c.id, body)
  }

  const end = async (kind: 'block' | 'report' | 'unmatch') => {
    setWorking(true)
    const name = first.toUpperCase()
    if (kind === 'unmatch') {
      const ok = await useConnect.getState().remove(c.id)
      useGame.getState().showToast(ok ? `UNMATCHED · THE CHAT WITH ${name} IS GONE` : 'COULDN’T UNMATCH · TRY AGAIN', ok ? 'info' : 'bad')
    } else if (kind === 'block') {
      const ok = await blockMember(c.other.id)
      useGame
        .getState()
        .showToast(ok ? `${name} IS BLOCKED · NEITHER OF YOU CAN CONNECT AGAIN` : 'COULDN’T BLOCK · TRY AGAIN', ok ? 'info' : 'bad')
    } else {
      const r = await reportMember(c.id, reason)
      const msg = { ok: 'REPORTED + BLOCKED · THANKS, WE’LL LOOK AT IT', limit: 'COULDN’T REPORT · THAT’S TODAY’S REPORTS USED UP', failed: 'COULDN’T REPORT · TRY AGAIN' }[r]
      useGame.getState().showToast(msg, r === 'ok' ? 'info' : 'bad')
    }
    setWorking(false)
  }

  return (
    <div className="ch">
      <div className="ch-head">
        <button className="pp-btn slant ch-back" onClick={onBack} aria-label="All chats">
          <span className="unslant">◀</span>
        </button>
        <span className="cf-swatch" style={{ background: accent }} />
        <div className="ch-who">
          <b>{c.other.name.toUpperCase()}</b>
          <em>
            {c.other.role} · {placeName(c.other.location)}
          </em>
        </div>
        <button className={`ch-more${menu ? ' ch-more--on' : ''}`} onClick={() => setMenu(menu ? null : 'menu')} aria-label="More">
          •••
        </button>
      </div>

      {menu === 'menu' && (
        <div className="ch-menu">
          {there && (
            <button
              className="ch-menu-item"
              onClick={() => {
                useGame.getState().setConnectOpen(false)
                goTo({ kind: 'person', id: c.other.id })
              }}
            >
              FIND {first.toUpperCase()} IN THE CITY ▸
            </button>
          )}
          <button className="ch-menu-item" onClick={() => setMenu('unmatch')}>
            UNMATCH
          </button>
          <button className="ch-menu-item ch-menu-item--bad" onClick={() => setMenu('block')}>
            BLOCK
          </button>
          <button className="ch-menu-item ch-menu-item--bad" onClick={() => setMenu('report')}>
            REPORT
          </button>
        </div>
      )}

      {(menu === 'unmatch' || menu === 'block' || menu === 'report') && (
        <div className="ch-confirm">
          <b>
            {menu === 'unmatch'
              ? `UNMATCH ${first.toUpperCase()}?`
              : menu === 'block'
                ? `BLOCK ${first.toUpperCase()}?`
                : `REPORT ${first.toUpperCase()}?`}
          </b>
          <p>
            {menu === 'unmatch'
              ? 'This chat is deleted for both of you. You can connect again later.'
              : menu === 'block'
                ? 'This chat is deleted for both of you, and neither of you can connect again. They aren’t told.'
                : 'We get a copy of this chat to review, then they’re blocked and the chat is deleted for both of you. They aren’t told who reported them.'}
          </p>
          {menu === 'report' && (
            <textarea
              className="cr-answer ch-reason"
              rows={2}
              maxLength={500}
              value={reason}
              placeholder="What happened? (optional)"
              onChange={(e) => setReason(e.target.value)}
              aria-label="What happened"
            />
          )}
          <div className="ch-confirm-row">
            <button className="pp-btn slant cn-btn" onClick={() => setMenu(null)} disabled={working}>
              <span className="unslant">CANCEL</span>
            </button>
            <button className="pp-btn slant cn-btn ch-danger" onClick={() => void end(menu)} disabled={working}>
              <span className="unslant">
                {working ? '…' : menu === 'unmatch' ? 'UNMATCH' : menu === 'block' ? 'BLOCK' : 'REPORT + BLOCK'}
              </span>
            </button>
          </div>
        </div>
      )}

      <div className="ch-list" ref={list} onScroll={onScroll}>
        {!more && (
          <div className="ch-start">
            <span className="ch-start-e">{i.emoji}</span>
            <span>
              <b>
                {asker.split(' ')[0].toUpperCase()} ASKED TO {i.label} · IT’S A MATCH
              </b>
              {c.note && <q className="cn-note">{c.note}</q>}
            </span>
          </div>
        )}
        {failed && !loaded && (
          <button className="ch-retry ch-load-failed" onClick={() => void openThread(c.id)}>
            COULDN’T LOAD THIS CHAT · RETRY
          </button>
        )}
        {loaded && msgs.length === 0 && <p className="ch-empty">Say hi. You both want to {i.verb} — suggest a time and a place.</p>}
        {msgs.map((m, n) => {
          const mine = m.sender_id === myId
          const prev = msgs[n - 1]
          const next = msgs[n + 1]
          const gap = !prev || prev.sender_id !== m.sender_id || Date.parse(m.created_at) - Date.parse(prev.created_at) > RUN_MS
          const runEnd = !next || next.sender_id !== m.sender_id || Date.parse(next.created_at) - Date.parse(m.created_at) > RUN_MS
          const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at)
          const tick = mine && runEnd ? tickOf(m) : null
          // under your very last message, once they've seen it
          const seen = mine && !next && m.seen_at ? seenLabel(m.seen_at, now) : null
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="ch-day" role="separator">
                  <span>{dayLabel(m.created_at, now)}</span>
                </div>
              )}
              <div className={`ch-msg${mine ? ' ch-msg--me' : ''}${gap ? ' ch-msg--gap' : ''}`} data-mid={mine || m.pending ? undefined : m.id}>
                <div className={`ch-bubble${m.pending ? ' ch-bubble--pending' : ''}${m.failed ? ' ch-bubble--failed' : ''}`}>{m.body}</div>
                {m.failed ? (
                  <button className="ch-retry" onClick={() => void sendMessage(c.id, m.body, m.id)}>
                    {m.failed} · RETRY
                  </button>
                ) : (
                  (gap || tick) && (
                    <small className="ch-time">
                      {gap && (m.pending ? 'SENDING…' : clock(m.created_at))}
                      {tick && <TickMark t={tick} />}
                      {seen && <span className="ch-seen">{seen}</span>}
                    </small>
                  )
                )}
              </div>
            </Fragment>
          )
        })}
        {typing && (
          <div className="ch-msg ch-msg--gap ch-typing" aria-live="polite">
            <div className="ch-bubble">
              <span className="ch-dots" aria-hidden>
                <i />
                <i />
                <i />
              </span>
              <span className="ch-typing-who">{first.toUpperCase()} IS TYPING…</span>
            </div>
          </div>
        )}
      </div>
      {/* its own row under the list, so it never covers a message */}
      {jump && (
        <div className="ch-jump-bar">
          <button
            className="ch-jump slant"
            onClick={() => {
              const el = list.current
              if (el) el.scrollTop = el.scrollHeight
              stick.current = true
              setJump(false)
            }}
          >
            <span className="unslant">↓ NEW MESSAGE</span>
          </button>
        </div>
      )}

      <div className="ch-compose">
        <textarea
          ref={input}
          className="cr-answer ch-input"
          rows={1}
          value={draft}
          maxLength={MSG_MAX}
          placeholder={`Message ${first}…`}
          enterKeyHint="send"
          onChange={(e) => {
            setDraft(e.target.value)
            if (e.target.value.trim()) sendTyping(c.id)
          }}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter is a new line (on a phone keyboard, the send key)
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.stopPropagation()
              send()
            }
          }}
          aria-label={`Message to ${first}`}
        />
        <button className="btn-primary slant ch-send" onClick={send} disabled={!draft.trim()} aria-label="Send">
          <span className="unslant">SEND</span>
        </button>
        {MSG_MAX - draft.length < 80 && <em className="ch-count">{MSG_MAX - draft.length}</em>}
      </div>
      <p className="cn-fine ch-fine">Only the two of you can read this. Unmatching deletes it for both.</p>
    </div>
  )
}
