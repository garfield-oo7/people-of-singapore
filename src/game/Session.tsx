'use client'

import { useEffect } from 'react'
import type { AuthChangeEvent, Session as AuthSession } from '@supabase/supabase-js'
import { APPLICATIONS_FREE } from '@/lib/apply'
import { supabase } from '@/lib/supabase'
import { directorySessionVersion, refreshDirectory, setDirectorySession, useDirectory } from './people/directory'
import { clearOnboardingDraft, pendingAction, redeemInvite, submitApplication, submitProfile, useOnboarding } from './onboarding'
import { SIGNIN_KEY, isMember, useAccess } from './access'
import { useGame } from './store'
import { useConnect } from './connect'
import { catchUpChat, startChat, stopChat } from './chat'
import { useInvites } from './invites'

/** Requests, matches, chats and your email setting (Phase 5G). Members only; a no-op otherwise. */
function refreshConnect() {
  const c = useConnect.getState()
  if (!useDirectory.getState().userId) {
    stopChat()
    return c.reset()
  }
  void c.loadSettings()
  void c.load()
  void startChat()
  // messages the live channel missed, acknowledged as received (chat.ts)
  void catchUpChat()
}

/** True once, right after signing in with a code sent from the sign-in screen. */
function takeSignin() {
  try {
    if (!localStorage.getItem(SIGNIN_KEY)) return false
    localStorage.removeItem(SIGNIN_KEY)
    return true
  } catch {
    return false
  }
}

/** Keeps auth + the people directory in sync; finishes a profile once the emailed code signs you in. */
export function Session() {
  useEffect(() => {
    let disposed = false
    const unbind = useDirectory.subscribe((next, prev) => {
      if (next.userId === prev.userId) return
      stopChat()
      useConnect.getState().reset()
      useInvites.getState().reset()
      useGame.setState({ connectOpen: false, invitesOpen: false, profileOpen: false, statusOpen: false, openId: null, toast: null })
      if (prev.userId) {
        clearOnboardingDraft()
        const game = useGame.getState()
        if (game.phase === 'create' && useAccess.getState().stage !== 'signin') game.endCreate()
        useAccess.setState({ status: 'ghost', reason: null, resend: false, editing: false, paying: false, payError: null })
      }
    })
    if (!supabase) {
      void refreshDirectory()
      return unbind
    }
    const finishAuth = async (event: AuthChangeEvent, session: AuthSession | null, owner: number) => {
      if (disposed || owner !== directorySessionVersion()) return
      await refreshDirectory({ initialUserId: event === 'INITIAL_SESSION' ? session?.user.id : undefined })
      if (disposed || owner !== directorySessionVersion()) return
      refreshConnect()
      const d = useOnboarding.getState().draft
      const email = session?.user.email
      // each write below is bound to this email: if another tab switches the account meanwhile, it is not written
      const todo = event === 'SIGNED_IN' ? pendingAction(d, email) : null
      // started for another email (someone else on this browser): never finish it on this account
      if (todo === 'stale') useOnboarding.getState().patch({ pendingSubmit: false, pendingApply: false, pendingInvite: '', pendingFor: '' })
      if (todo === 'apply') {
        // pay path: the email is confirmed — save the application (nothing goes live)
        const r = await submitApplication(email)
        if (owner !== directorySessionVersion()) return
        if (!r.ok) {
          if (useAccess.getState().result === 'confirm') useAccess.setState({ stage: 'steps', result: null })
          return useGame.getState().showToast('COULDN’T SAVE APPLICATION · TRY AGAIN', 'bad')
        }
        // sent again over one filed before the email was confirmed: it's in the queue already, nothing to pay
        if (r.status === 'under_review') {
          useAccess.setState({ status: 'review', resend: false, stage: 'result', result: 'review' })
          return useGame.getState().showToast('EMAIL CONFIRMED · SENT FOR REVIEW', 'good')
        }
        // they already pressed "submit": carry on to the checkout (or, while free, straight to review)
        useAccess.setState({ status: 'applied', stage: 'result', result: 'saved' })
        await useAccess.getState().pay(email)
        if (owner !== directorySessionVersion()) return
        const { status, payError } = useAccess.getState()
        if (payError) return useGame.getState().showToast('APPLICATION SAVED · TRY SENDING AGAIN', 'bad')
        if (status === 'review') useGame.getState().showToast('EMAIL CONFIRMED · SENT FOR REVIEW', 'good')
        return
      }
      // back from the Dodo checkout: ?paid=1&payment_id=…&status=…
      const back = new URLSearchParams(window.location.search)
      const paymentId = back.get('payment_id')
      if (paymentId && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')) {
        const url = new URL(window.location.href)
        ;['paid', 'payment_id', 'status', 'subscription_id', 'email'].forEach((k) => url.searchParams.delete(k))
        window.history.replaceState(null, '', url)
        if (!APPLICATIONS_FREE) return useAccess.getState().confirmPayment(paymentId)
      }
      await useAccess.getState().loadApplication()
      if (owner !== directorySessionVersion()) return
      if (event === 'SIGNED_IN' && takeSignin()) {
        // back from a plain sign-in: say where they stand
        const { me } = useDirectory.getState()
        const st = useAccess.getState().status
        const msg = isMember(me, st)
          ? 'WELCOME BACK'
          : st === 'applied'
            ? APPLICATIONS_FREE ? 'WELCOME BACK · SEND YOUR APPLICATION FOR REVIEW' : 'WELCOME BACK · PAY TO SEND YOUR APPLICATION'
            : st === 'review'
              ? 'WELCOME BACK · YOUR APPLICATION IS UNDER REVIEW'
              : st === 'rejected'
                ? 'WELCOME BACK · SEE YOUR APPLICATION'
                : 'SIGNED IN'
        useGame.getState().showToast(msg, 'good')
        return
      }
      if (todo === 'invite' || todo === 'profile') {
        // invite path: the code makes you live instantly; otherwise the old profile save
        const r = todo === 'invite' ? await redeemInvite(email) : await submitProfile(email)
        if (owner !== directorySessionVersion()) return
        const okMsg = todo === 'invite' ? 'YOU’RE LIVE · WELCOME TO THE CITY' : 'YOU’RE VISIBLE · LIVE FOR EVERYONE ONCE APPROVED'
        useGame.getState().showToast(r.ok ? okMsg : `COULDN’T FINISH — ${r.error?.toUpperCase()}`, r.ok ? 'good' : 'bad')
      }
    }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setDirectorySession(session?.user ?? null)
      const owner = directorySessionVersion()
      // The auth callback runs under the auth client's lock. Reads can start after it returns.
      setTimeout(() => void finishAuth(event, session, owner), 0)
    })
    // keep the street fresh as new people get approved
    // and your connections: new requests and matches show up within a minute, or when you come back
    const tick = async () => {
      await refreshDirectory()
      if (!disposed) refreshConnect()
    }
    const id = setInterval(tick, 60_000)
    const onVisible = () => document.visibilityState === 'visible' && void tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      disposed = true
      unbind()
      data.subscription.unsubscribe()
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return null
}
