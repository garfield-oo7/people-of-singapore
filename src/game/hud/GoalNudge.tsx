'use client'

import './goal.css'
import { useEffect, useRef, useState } from 'react'
import { useDirectory } from '../people/directory'
import { activeStatus, useExpiryTick, useMyStatus, type Status } from '../status'
import { useGame } from '../store'
import { useMap } from '../map/state'
import { useNet } from '../net/useNet'
import { isTouch } from '../device'
import { openYou } from './YouPanel'

// ADD YOUR GOAL: a member with no goal, or one that ran out, is asked for one, with the live cities' timing and copy.
// A callout rises over your own tag (bottom right, the tag that opens the You panel and then shows the goal) a moment
// after you arrive, shrinks to a pill after a while (or on LATER) and stays as the pill; once the server has your goal
// it turns into a short "You're on the map" and goes. Only over the plain street: its clocks stop while a panel or
// the map covers it, so the card is never spent unseen.

/** wait → full → pill (LATER or time) · goal saved: full/pill → done → gone · no longer a member: gone · goal gone again: gone/done → pill */
type Mode = 'wait' | 'full' | 'pill' | 'done' | 'gone'

const CARD_AFTER_MS = 3500
const PILL_AFTER_MS = 8500
const DONE_FOR_MS = 2400

/** The card drops in once a session; after that the nudge comes back as the pill. */
let cardShown = false

/** What to nudge about: no goal, or a goal that has run out. null = nothing. */
export function goalNeed(member: boolean, saved: Status | null, now = Date.now()): 'missing' | 'expired' | null {
  if (!member || activeStatus(saved, now)) return null
  return saved && (saved.text.trim() || saved.emoji.trim()) ? 'expired' : 'missing'
}

export function GoalNudge() {
  const member = useDirectory((s) => s.me?.status === 'approved')
  // what the server has, not the goal shown while a save is out: a save that fails must not say you're on the map
  const saved = useMyStatus((s) => s.confirmed)
  const saving = useMyStatus((s) => s.saving)
  useExpiryTick(saved?.expiresAt)
  const need = goalNeed(member, saved)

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
  // the card's clocks run only while it could be seen: a save that is out hides it, so it must not use up its time
  const free = street && !mapOpen && !elsewhere && !saving

  const [mode, setMode] = useState<Mode>(cardShown ? 'pill' : 'wait')

  useEffect(() => {
    if (!need || mode !== 'wait' || !free) return
    const id = setTimeout(() => setMode('full'), CARD_AFTER_MS)
    return () => clearTimeout(id)
  }, [need, mode, free])

  useEffect(() => {
    if (mode !== 'full' || !need || !free) return
    cardShown = true
    const id = setTimeout(() => setMode('pill'), PILL_AFTER_MS)
    return () => clearTimeout(id)
  }, [mode, need, free])

  useEffect(() => {
    if (mode !== 'done') return
    const id = setTimeout(() => setMode('gone'), DONE_FOR_MS)
    return () => clearTimeout(id)
  }, [mode])

  // the server took a goal, you stopped being a member, or the goal ran out again, since the last render
  const had = useRef(!!need)
  useEffect(() => {
    const before = had.current
    had.current = !!need
    if (before && !need) setMode((m) => (m === 'full' || m === 'pill' ? (member ? 'done' : 'gone') : m))
    else if (!before && need) setMode((m) => (m === 'gone' || m === 'done' ? 'pill' : m))
  }, [need, member])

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
    <div className="ga ga--card slant" data-goal-state={need ?? undefined} role="status">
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
