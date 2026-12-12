'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useDirectory } from '../people/directory'
import { useOnboarding } from '../onboarding'
import { useNet } from '../net/useNet'
import { getCharacter } from '../characters/roster'
import { isTyping, requestLook } from '../player/input'
import { useGame } from '../store'
import { hasApplicationToView, useAccess, viewApplication } from '../access'
import { useCanSetStatus } from './StatusEditor'
import { MemberDialog } from './MemberDialog'

// THE YOU PANEL — one panel, three tabs: GOAL (N) · INVITES (I) · PROFILE (P). V opens it (on your goal when you
// can set one), as on the live cities. Opened from your tag bottom-right, the keys, the pause menu or the missions. design.md §10.6: the same
// right-hand panel as someone's profile (slanted edge, full height, your character's colour on top); the
// street stays visible on the left. A bottom sheet on phones.

/** When the last tab switch happened: a switch keeps the panel still instead of sliding it in again. */
let switchedAt = 0
let openedFromYou = false

export type YouTab = 'profile' | 'status' | 'invites'

const KEY: Record<YouTab, string> = { profile: 'P', status: 'N', invites: 'I' }
const LABEL: Record<YouTab, string> = {
  profile: 'PROFILE',
  status: 'GOAL',
  invites: 'INVITES',
}

/** Which tab is open, or null. */
export function youTab(g: { profileOpen: boolean; statusOpen: boolean; invitesOpen: boolean }): YouTab | null {
  return g.profileOpen ? 'profile' : g.statusOpen ? 'status' : g.invitesOpen ? 'invites' : null
}

export function openYou(tab: YouTab) {
  const g = useGame.getState()
  if (youTab(g)) switchedAt = performance.now()
  else openedFromYou = document.activeElement?.matches('button.you') ?? false
  if (tab === 'profile') g.setProfileOpen(true)
  else if (tab === 'status') g.setStatusOpen(true)
  else g.setInvitesOpen(true)
}

export function closeYou() {
  const restoreYou = openedFromYou
  openedFromYou = false
  useGame.setState({
    profileOpen: false,
    statusOpen: false,
    invitesOpen: false,
  })
  requestLook()
  if (restoreYou && useNet.getState().status !== 'replaced') {
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('button.you')?.focus())
  }
}

/** The panel itself, shared by the three tabs. */
export function YouShell({ label, children, onClose = closeYou, onCancel }: {
  label: string
  children: ReactNode
  onClose?: () => void
  onCancel?: () => void
}) {
  const character = useDirectory((s) => s.me?.character)
  const [still] = useState(() => performance.now() - switchedAt < 400)
  return (
    <MemberDialog label={label} onClose={onClose} onCancel={onCancel}>
      <aside
        className={`pp you-pp${still ? ' you-pp--still' : ''}`}
        style={{
          ['--accent' as string]: character ? getCharacter(character).accent : 'var(--saffron)',
        }}
      >
        <div className="pp-inner">{children}</div>
      </aside>
    </MemberDialog>
  )
}

/** The tabs a member has: invites only once you're live; a goal only where it can be seen. */
function useTabs(): YouTab[] {
  const member = useDirectory((s) => s.me?.status === 'approved')
  const canStatus = useCanSetStatus()
  const has = useDirectory((s) => !!s.me)
  return [...(canStatus ? (['status'] as const) : []), ...(member ? (['invites'] as const) : []), ...(has ? (['profile'] as const) : [])]
}

/** The panel's header: the tabs on the left, ESC on the right. Replaces each tab's own tag. */
export function YouTabs({ active, onClose }: { active: YouTab; onClose?: () => void }) {
  const tabs = useTabs()
  return (
    <div className="cr-top you-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t}
          role="tab"
          aria-selected={t === active}
          className={`you-tab slant${t === active ? ' you-tab--on' : ''}`}
          onClick={() => t !== active && openYou(t)}
        >
          <span className="unslant">
            {LABEL[t]} <span className="keycap">{KEY[t]}</span>
          </span>
        </button>
      ))}
      <button className="pp-close st-close" onClick={onClose ?? closeYou} aria-label="Close">
        <span className="keycap">ESC</span>
      </button>
    </div>
  )
}

const TAB_KEY: Record<string, YouTab> = { KeyN: 'status', KeyI: 'invites', KeyP: 'profile' }

/**
 * N / I / P from the street open that tab; inside the panel they switch tabs; the open tab's key closes it.
 * V opens the panel on your goal (your profile when you can't set one yet) and closes it again.
 */
export function useYouKeys() {
  const canStatus = useCanSetStatus()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // plain keys only: Ctrl/Cmd+P is the browser's print, Ctrl+V a paste
      if ((e.code !== 'KeyV' && !TAB_KEY[e.code]) || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return
      const g = useGame.getState()
      const me = useDirectory.getState().me
      if (g.phase !== 'play' || !me || g.openId || g.searchOpen || g.paused || g.portalOpen || g.travel || g.connectOpen) return
      if (e.code === 'KeyV') {
        e.preventDefault()
        if (youTab(g)) closeYou()
        else openYou(canStatus ? 'status' : 'profile')
        return
      }
      const tab = TAB_KEY[e.code]
      if (tab === 'status' && !canStatus) return
      if (tab === 'invites' && me.status !== 'approved') return
      e.preventDefault()
      if (youTab(g) === tab) closeYou()
      else openYou(tab)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canStatus])
}

/** Jump into the Become Visible steps at one section (members: look 0 · who 1 · building 2 · links 3 · hang out 4). */
function edit(step: number) {
  const ob = useOnboarding.getState()
  ob.fromProfile()
  ob.setStep(step)
  useAccess.setState({ editing: true })
  useGame.getState().startCreate()
}

const host = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

/** PROFILE — what the city sees of you, one row per section; each row jumps into that step to edit it. */
export function ProfilePanel() {
  const open = useGame((s) => s.profileOpen && s.phase === 'play')
  const me = useDirectory((s) => s.me)
  const hasProfile = !!me
  const net = useNet((s) => s.status)
  const access = useAccess((s) => s.status)
  const resend = useAccess((s) => s.resend)
  useYouKeys()

  useEffect(() => {
    if (!open) return
    if (!hasProfile) return closeYou()
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeYou()
      }
      if (e.code === 'Enter' && !e.repeat && !(e.target as HTMLElement).closest('button')) {
        e.preventDefault()
        e.stopPropagation()
        edit(1)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, hasProfile])

  if (!open || !me) return null

  const live = me.status === 'approved'
  const elsewhere = live && net === 'replaced'
  const state = elsewhere ? 'LIVE IN ANOTHER TAB' : live ? 'LIVE ON THE MAP' : me.status === 'hidden' ? 'HIDDEN' : 'PENDING APPROVAL'
  const links = [me.portfolio && host(me.portfolio), me.linkedin && 'LinkedIn', me.x && `@${me.x.replace(/^@/, '')}`].filter(Boolean) as string[]

  const rows: { label: string; value: string | null; step: number }[] = [
    { label: 'LOOK', value: getCharacter(me.character).name, step: 0 },
    {
      label: 'WHO YOU ARE',
      value: [me.role, me.company].filter(Boolean).join(' · ') + (me.open_to_work ? ' · Open to work' : ''),
      step: 1,
    },
    { label: 'BUILDING', value: me.building || null, step: 2 },
    { label: 'LINKS', value: links.length ? links.join(' · ') : null, step: 3 },
    { label: 'HANGS OUT IN', value: me.location || null, step: 4 },
  ]

  return (
    <YouShell label="Your profile">
      <YouTabs active="profile" />
      <h2 className="cr-title" tabIndex={-1} data-dialog-initial-focus>{me.name.toUpperCase()}</h2>
      <p className={`you-p-state${live && !elsewhere ? ' you-p-state--live' : ''}`}>
        <span className="np-dot" /> {state}
      </p>

      <div className="you-rows">
        {hasApplicationToView(me, access) && (
          <button className="you-row" onClick={viewApplication}>
            <span className="cr-label">YOUR APPLICATION</span>
            <span className="you-row-v">
              {access === 'applied'
                ? 'Saved, not sent yet'
                : access === 'rejected'
                  ? 'Not approved this time'
                  : resend
                    ? 'Send it again so it can be reviewed'
                    : 'Under review'}
            </span>
            <span className="you-row-go">VIEW ▸</span>
          </button>
        )}
        {rows.map((r) => (
          <button key={r.label} className="you-row" onClick={() => edit(r.step)}>
            <span className="cr-label">{r.label}</span>
            <span className={`you-row-v${r.value ? '' : ' you-row-v--empty'}`}>{r.value ?? 'Not added yet'}</span>
            <span className="you-row-go">EDIT ▸</span>
          </button>
        ))}
      </div>
    </YouShell>
  )
}
