'use client'

import './goal.css'
import { useEffect, useRef, useState } from 'react'
import { useDirectory } from '../people/directory'
import { activeStatus, useMyStatus, type Status } from '../status'
import { useGame } from '../store'
import { useMap } from '../map/state'
import { useNet } from '../net/useNet'
import { isTouch } from '../device'
import { openYou } from './YouPanel'

// ADD YOUR GOAL: a member with no goal, or one that ran out, is asked for one, with the live cities' timing and copy.
// A callout rises over your own tag (bottom right, the tag that opens the You panel and then shows the goal) a moment
// after you arrive, shrinks to a pill after a while (or on LATER) and stays as the pill; setting a goal turns it into
// a short "You're on the map" and it goes. Only over the plain street.

/** wait → full → pill (✕ or time) · goal set: full/pill → done → gone · goal gone again: gone/done → pill */
type Mode = 'wait' | 'full' | 'pill' | 'done' | 'gone'

const CARD_AFTER_MS = 3500
const PILL_AFTER_MS = 8500
const DONE_FOR_MS = 2400
/** an expiry passes while you stand still: look again this often */
const RECHECK_MS = 30_000

/** The card drops in once a session; after that the nudge comes back as the pill. */
let cardShown = false

/** What to nudge about: no goal, or a goal that has run out. null = nothing. */
export function goalNeed(member: boolean, saved: Status | null, now = Date.now()): 'missing' | 'expired' | null {
  if (!member || activeStatus(saved, now)) return null
  return saved && (saved.text.trim() || saved.emoji.trim()) ? 'expired' : 'missing'
}

export function GoalNudge() {
  const member = useDirectory((s) => s.me?.status === 'approved')
  const saved = useMyStatus((s) => s.status)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), RECHECK_MS)
    return () => clearInterval(id)
  }, [])
  const need = goalNeed(member, saved, now)

  const street = useGame(
    (s) =>
      s.phase === 'play' &&
      !s.openId &&
      !s.searchOpen &&
      !s.statusOpen &&
      !s.connectOpen &&
      !s.invitesOpen &&
      !s.profileOpen &&
      !s.paused &&
      !s.portalOpen &&
      !s.travel &&
      !s.trip,
  )
  const mapOpen = useMap((s) => s.open)
  const elsewhere = useNet((s) => s.status === 'replaced')
  const free = street && !mapOpen && !elsewhere

  const [mode, setMode] = useState<Mode>(cardShown ? 'pill' : 'wait')

  useEffect(() => {
    if (!need || mode !== 'wait') return
    const id = setTimeout(() => {
      cardShown = true
      setMode('full')
    }, CARD_AFTER_MS)
    return () => clearTimeout(id)
  }, [need, mode])

  useEffect(() => {
    if (mode !== 'full') return
    const id = setTimeout(() => setMode('pill'), PILL_AFTER_MS)
    return () => clearTimeout(id)
  }, [mode])

  useEffect(() => {
    if (mode !== 'done') return
    const id = setTimeout(() => setMode('gone'), DONE_FOR_MS)
    return () => clearTimeout(id)
  }, [mode])

  // a goal was set (or ran out again) since the last render
  const had = useRef(!!need)
  useEffect(() => {
    const before = had.current
    had.current = !!need
    if (before && !need) setMode((m) => (m === 'full' || m === 'pill' ? 'done' : m))
    else if (!before && need) setMode((m) => (m === 'gone' || m === 'done' ? 'pill' : m))
  }, [need])

  if (!free || mode === 'wait' || mode === 'gone' || (!need && mode !== 'done')) return null

  const open = () => openYou('status')
  const key = !isTouch && <span className="keycap">N</span>

  if (mode === 'done') {
    return (
      <div className="ga ga--done slant" role="status">
        <span className="unslant ga-pill-in">
          <span className="ga-tick" aria-hidden>
            ✓
          </span>
          You’re on the map
        </span>
      </div>
    )
  }

  if (mode === 'pill') {
    return (
      <button className="ga ga--pill slant" onClick={open}>
        <span className="unslant ga-pill-in">
          <span className="ga-dot" aria-hidden />
          {need === 'expired' ? 'Your goal expired' : 'Add your goal'}
          {key}
        </span>
      </button>
    )
  }

  return (
    <div className="ga ga--card slant" role="status">
      <div className="unslant ga-body">
        <span className="ga-mark" aria-hidden>
          ?
        </span>
        <div className="ga-copy">
          <b className="ga-title">{need === 'expired' ? 'Your goal expired.' : 'Nobody knows what you’re here for.'}</b>
          <span className="ga-line">Tell the city what you’re looking for, so the right people walk over.</span>
          <div className="ga-acts">
            <button className="btn-primary slant ga-go" onClick={open}>
              <span className="unslant">ADD YOUR GOAL {key}</span>
            </button>
            <button className="ga-later" onClick={() => setMode('pill')}>
              LATER
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
