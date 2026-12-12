'use client'

import { useEffect } from 'react'
import { useNet } from '../net/useNet'
import { useDirectory } from '../people/directory'
import { useOnboarding } from '../onboarding'
import { guestOnly, signInFirst, useAccess } from '../access'
import { isMapOpen } from '../map/state'
import { activeStatus, useExpiryTick, useMyStatus } from '../status'
import { openYou } from './YouPanel'
import { useCanSetStatus } from './StatusEditor'
import { useGame } from '../store'
import { isTyping } from '../player/input'
import { APPLICATIONS_FREE } from '@/lib/apply'

/** What the ghost bar says in each access state (CLAUDE.md Phase 5D). */
const GHOST_COPY = {
  ghost: { title: 'YOU’RE INVISIBLE', line: 'Nobody in the city can see you yet.', cta: 'BECOME VISIBLE' },
  applied: { title: 'ONE STEP LEFT', line: APPLICATIONS_FREE ? 'Send your application for review.' : 'Pay the application fee to send it for review.', cta: 'FINISH APPLYING' },
  review: { title: 'UNDER REVIEW', line: 'You’re a ghost until a reviewer approves you.', cta: 'VIEW STATUS' },
  rejected: { title: 'NOT APPROVED', line: APPLICATIONS_FREE ? 'A member can still invite you in.' : 'Fee refunded. A member can still invite you in.', cta: 'SEE DETAILS' },
  visible: { title: 'APPROVED', line: 'Sign in with your email to go live.', cta: 'VIEW' },
} as const

/** Not signed in: guests, and applicants waiting from this browser (they sign in once approved). */
const canSignIn = (s: keyof typeof GHOST_COPY) => s === 'ghost' || s === 'review'

/** Bottom-right: the invisible guest's call to action, or your own status card. */
export function YouCard() {
  const phase = useGame((s) => s.phase)
  const busy = useGame((s) => !!s.openId || s.searchOpen || s.statusOpen || s.connectOpen || s.invitesOpen || s.profileOpen || s.paused)
  const tracking = useGame((s) => !!s.trip)
  const netStatus = useNet((s) => s.status)
  const startCreate = useGame((s) => s.startCreate)
  const me = useDirectory((s) => s.me)
  const status = useAccess((s) => s.status)
  const saved = useMyStatus((s) => s.status)
  useExpiryTick(saved?.expiresAt) // a goal that runs out while you stand still leaves your tag
  const myStatus = activeStatus(saved)
  const canStatus = useCanSetStatus()
  const invited = useAccess((s) => !!s.linkCode)
  const signedIn = useDirectory((s) => !!s.userId)
  const combinedEntry = signInFirst(status, invited, signedIn)

  const become = () => {
    const ob = useOnboarding.getState()
    if (useDirectory.getState().me) {
      ob.fromProfile()
      ob.setStep(1)
    } else ob.setStep(0)
    startCreate()
  }

  // returning members and applicants: straight to the sign-in screen (same as the pause menu)
  const signIn = () => {
    useAccess.setState({ signinNext: true })
    startCreate()
  }

  // links from the approval email: /?signin opens the sign-in screen
  useEffect(() => {
    if (guestOnly || phase !== 'play' || signedIn) return
    const url = new URL(window.location.href)
    if (!url.searchParams.has('signin')) return
    url.searchParams.delete('signin')
    window.history.replaceState(null, '', url)
    signIn()
  }, [phase, signedIn])

  // Y opens the entry screen for guests. Members use Y for Nearby.
  useEffect(() => {
    if (guestOnly) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyV' && e.code !== 'KeyL' && e.code !== 'KeyY') return
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || isTyping(e)) return
      const g = useGame.getState()
      if (g.phase !== 'play' || g.openId || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen || g.portalOpen || g.travel || isMapOpen()) return
      const { me, userId } = useDirectory.getState()
      if (me) return
      const { status, linkCode } = useAccess.getState()
      if (e.code === 'KeyV' || signInFirst(status, !!linkCode, !!userId)) return become()
      if (e.code === 'KeyL' && !userId && canSignIn(status)) signIn()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (guestOnly || phase !== 'play' || busy) return null

  if (!me) {
    // the tracking banner owns top-centre while you're heading to someone
    if (tracking) return null
    return (
      <div className="ghostbar slant" data-guest-entry={combinedEntry || undefined}>
        <span className="unslant ghostbar-inner">
          <svg className="ghostbar-icon" viewBox="0 0 24 32" aria-hidden>
            <circle cx="12" cy="8" r="5.5" />
            <path d="M2.5 31v-7.5C2.5 18 6.8 15.5 12 15.5s9.5 2.5 9.5 8V31" />
          </svg>
          <span className="ghostbar-text">
            <b>{GHOST_COPY[status].title}</b>
            <span>{combinedEntry ? 'Sign in or join to appear on the map.' : GHOST_COPY[status].line}</span>
          </span>
          <button className={`btn-primary slant ghostbar-cta${status === 'rejected' ? ' ghostbar-cta--quiet' : ''}`} onClick={become}>
            <span className="unslant">
              {status === 'ghost' && invited ? 'USE YOUR INVITE' : GHOST_COPY[status].cta} <span className="keycap">V</span>
            </span>
          </button>
          {!signedIn && !combinedEntry && canSignIn(status) && (
            <button className="btn-primary slant ghostbar-cta ghostbar-signin" onClick={signIn}>
              <span className="unslant">
                SIGN IN <span className="keycap">L</span>
              </span>
            </button>
          )}
        </span>
      </div>
    )
  }

  const live = me.status === 'approved'
  const elsewhere = live && netStatus === 'replaced'
  const state = elsewhere ? 'LIVE IN ANOTHER TAB' : live ? 'LIVE ON THE MAP' : me.status === 'hidden' ? 'HIDDEN' : 'PENDING APPROVAL'
  // one compact player tag; everything about you (profile, status, invites) lives in the YOU panel it opens
  return (
    <button className={`you slant${live && !elsewhere ? '' : ' you--off'}`} onClick={() => openYou(canStatus ? 'status' : 'profile')} aria-label={`You: ${state}. Open your goal, invites and profile`}>
      <span className="unslant you-body">
        <span className="you-head">
          <span className="np-dot" />
          <span className="you-name">{me.name.toUpperCase()}</span>
          <span className="keycap">V</span>
        </span>
        {!(live && !elsewhere) ? (
          <span className="you-state">{state}</span>
        ) : (
          canStatus &&
          myStatus && (
            <span className="you-note">
              {myStatus.emoji && <span className="you-note-e">{myStatus.emoji}</span>}
              <span className="you-note-t">{myStatus.text}</span>
            </span>
          )
        )}
      </span>
    </button>
  )
}

/** Short game-style confirmation toasts. */
export function Toast({ inDialog = false }: { inDialog?: boolean }) {
  const toast = useGame((s) => s.toast)
  const dialogOpen = useGame((s) => !!s.openId || s.profileOpen || s.statusOpen || s.invitesOpen || s.connectOpen)
  useEffect(() => {
    if (!toast || inDialog) return
    const id = setTimeout(() => useGame.setState({ toast: null }), 4200)
    return () => clearTimeout(id)
  }, [toast, inDialog])
  if (!toast || dialogOpen !== inDialog) return null
  return (
    <div className={`toast slant toast--${toast.tone}`} key={toast.id}>
      <span className="unslant">{toast.msg}</span>
    </div>
  )
}
