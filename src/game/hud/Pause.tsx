'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useDirectory } from '../people/directory'
import { signOut, useOnboarding } from '../onboarding'
import { openYou } from './YouPanel'
import { isTyping, requestLook } from '../player/input'
import { useGuestPlayer } from '../guestPlayer'
import { useGame } from '../store'
import { useAudio } from '../audio/engine'
import { guestOnly, signInFirst, useAccess } from '../access'
import { useConnect } from '../connect'
import { useInvites } from '../invites'
import { activeStatus, useMyStatus } from '../status'
import { useCanSetStatus } from './StatusEditor'
import { freePointerLook, isTouch } from '../device'
import { useMissions } from '../missionsStore'
import { useNet } from '../net/useNet'
import { isMapOpen, openMap, useMap } from '../map/state'
import { fullscreenMode, iphoneBrowser, isFullscreen, toggleFullscreen, type FullscreenMode } from '../fullscreen'

/** The keys that apply to you right now (keyboard only: phones have no CONTROLS section). */
function controlsFor(o: { member: boolean; hasProfile: boolean; signedIn: boolean; canStatus: boolean }): [string[], string][] {
  return [
    [['W', 'A', 'S', 'D'], 'MOVE'],
    [['SHIFT'], 'RUN'],
    [['MOUSE'], 'LOOK'],
    [['E'], 'TALK'],
    [['F'], 'FIND SOMEONE'],
    ...(o.member ? ([[['C'], 'CONNECTIONS']] as [string[], string][]) : []),
    [['V'], guestOnly ? 'LOCAL PLAYER' : o.hasProfile ? 'YOU: GOAL, INVITES, PROFILE' : 'BECOME VISIBLE'],
    ...(o.canStatus ? ([[['N'], 'GOAL']] as [string[], string][]) : []),
    ...(o.member ? ([[['I'], 'INVITES']] as [string[], string][]) : []),
    ...(o.hasProfile ? ([[['P'], 'YOUR PROFILE']] as [string[], string][]) : []),
    ...(o.member ? ([[['J'], 'MISSIONS']] as [string[], string][]) : []),
    ...(!guestOnly && !o.signedIn ? ([[['L'], 'SIGN IN']] as [string[], string][]) : []),
    [['T'], 'TRAVEL'],
    [['M'], 'MAP'],
    [['SHIFT', 'M'], 'MUTE'],
    [['ESC'], 'PAUSE'],
  ]
}

/** Esc while exploring. Opens from plain play only — profile, finder and creator keep their own Esc. */
export function Pause() {
  const phase = useGame((s) => s.phase)
  const paused = useGame((s) => s.paused)
  const setPaused = useGame((s) => s.setPaused)
  const replaced = useNet((s) => s.status === 'replaced')
  const open = phase === 'play' && paused && !replaced
  const dialog = useRef<HTMLDialogElement>(null)
  const startCreate = useGame((s) => s.startCreate)
  const showToast = useGame((s) => s.showToast)
  const me = useDirectory((s) => s.me)
  const guestName = useGuestPlayer((s) => s.look ? s.name : null)
  const signedIn = useDirectory((s) => !!s.userId)
  const combinedEntry = useAccess((s) => signInFirst(s.status, !!s.linkCode, signedIn))
  const canStatus = useCanSetStatus()
  // Day Zero missions: hide or bring back the tracker (members, until they're all done)
  const missions = useMissions((s) => (s.userId && !s.retired ? (s.hidden ? 'show' : 'hide') : null))
  const hasStatus = useMyStatus((s) => !!activeStatus(s.status))
  // one section open at a time, so the menu stays short; the opened one scrolls into view
  const [section, setSection] = useState<'sound' | 'controls' | 'fs' | null>(null)
  const sound = section === 'sound'
  const controls = section === 'controls'
  const fsHelp = section === 'fs'
  const toggle = (s: 'sound' | 'controls' | 'fs') => setSection((cur) => (cur === s ? null : s))
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!section) return
    const el = body.current?.querySelector(`[data-section="${section}"]`)
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [section])
  const [confirmOut, setConfirmOut] = useState(false)
  const [fsMode, setFsMode] = useState<FullscreenMode>(null)
  const [fsOn, setFsOn] = useState(false)

  const resume = () => {
    setPaused(false)
    requestLook()
  }

  useLayoutEffect(() => {
    const el = dialog.current
    if (!open || !el) return
    el.showModal()
    el.querySelector<HTMLButtonElement>('.pause-row--primary')?.focus()
    return () => el.close()
  }, [open])

  useEffect(() => {
    if (replaced && paused) setPaused(false)
  }, [replaced, paused, setPaused])

  useEffect(() => {
    // When a popup (portal menu, finder, profile) closes, the browser may still report
    // the mouse-lock drop or a repeated Esc a moment later. Those belong to the popup
    // that just closed — they must not open Pause.
    let overlayClosedAt = -1e9
    const unsub = useGame.subscribe((s, p) => {
      const was = p.portalOpen || p.searchOpen || p.statusOpen || p.connectOpen || p.invitesOpen || p.profileOpen || !!p.openId
      const now = s.portalOpen || s.searchOpen || s.statusOpen || s.connectOpen || s.invitesOpen || s.profileOpen || !!s.openId
      if (was && !now) overlayClosedAt = performance.now()
    })
    const unsubMap = useMap.subscribe((s, p) => {
      if (p.open && !s.open) overlayClosedAt = performance.now()
    })
    const plain = () => {
      const g = useGame.getState()
      const cinematic = g.trackStage === 'fly' || g.trackStage === 'hold'
      return (
        g.phase === 'play' && useNet.getState().status !== 'replaced' && !g.openId && !g.searchOpen && !g.statusOpen && !g.connectOpen && !g.invitesOpen && !g.profileOpen && !g.paused && !cinematic && !g.portalOpen && !g.travel && !isMapOpen() && performance.now() - overlayClosedAt > 700
      )
    }

    // Capture phase: we look at the state *before* the other Esc handlers close their own panels.
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('.near-panel')) return
      if (guestOnly && e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e) && plain()) {
        useGuestPlayer.getState().begin()
        startCreate()
        return
      }
      if (e.code !== 'Escape') return
      if (e.repeat) {
        if (useGame.getState().paused) e.preventDefault()
        return
      }
      if (freePointerLook && document.pointerLockElement) {
        document.exitPointerLock()
        return
      }
      const g = useGame.getState()
      if (g.paused) {
        e.preventDefault()
        // some browsers deliver the Esc that released the mouse as well — don't let it close us instantly
        if (performance.now() - g.pausedAt > 350) resume()
        return
      }
      if (plain()) g.setPaused(true)
    }
    // Mac can also release the cursor for a system shortcut while play continues.
    const onLock = () => {
      if (!freePointerLook && !document.pointerLockElement && !document.querySelector('.near-panel') && plain()) useGame.getState().setPaused(true)
    }

    window.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerlockchange', onLock)
    return () => {
      unsub()
      unsubMap()
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerlockchange', onLock)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!paused) {
      setSection(null)
      setConfirmOut(false)
    } else setFsMode(fullscreenMode())
  }, [paused])

  // Esc leaves full screen and pauses in the same moment, so read it live, not when the menu opens
  useEffect(() => {
    const sync = () => setFsOn(isFullscreen())
    sync()
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [])

  if (!open) return null

  const profile = () => {
    setPaused(false)
    if (me) return openYou('profile')
    if (guestOnly) useGuestPlayer.getState().begin()
    else useOnboarding.getState().setStep(0)
    startCreate()
  }

  const signIn = () => {
    setPaused(false)
    useAccess.setState({ signinNext: true })
    startCreate()
  }

  const leave = async () => {
    if (!confirmOut) return setConfirmOut(true)
    await signOut()
    // the next person on this browser starts clean, without a reload (security audit 2026-11-24, g12)
    useAccess.setState({ status: 'ghost', reason: null, result: null, resend: false })
    useMyStatus.setState({ status: null, draft: null })
    useConnect.getState().reset()
    useInvites.getState().reset()
    setPaused(false)
    showToast('SIGNED OUT · YOU’RE INVISIBLE AGAIN', 'info')
    requestLook()
  }

  const status = me ? (me.status === 'approved' ? 'LIVE ON THE MAP' : me.status === 'hidden' ? 'HIDDEN' : 'PENDING APPROVAL') : 'INVISIBLE'

  return (
    <dialog
      ref={dialog}
      className="pause pp-dialog"
      aria-labelledby="pause-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget) resume() }}
      onCancel={(e) => {
        e.preventDefault()
        if (performance.now() - useGame.getState().pausedAt > 350) resume()
      }}
      onClose={(e) => { if (e.currentTarget.isConnected && !e.currentTarget.open) resume() }}
    >
      <div className="pause-card">
        <header className="pause-bar">
          <span className="pause-title" id="pause-title">PAUSED</span>
          <span className="pause-who">
            {me ? (
              <>
                {me.name.toUpperCase()} <em>· {status}</em>
              </>
            ) : (
              <>
                {guestName?.toUpperCase() ?? 'GUEST'} <em>· {guestOnly ? 'LOCAL' : status}</em>
              </>
            )}
          </span>
        </header>

        <div className="pause-body" ref={body}>
          <button className="pause-row pause-row--primary" onClick={resume}>
            <span className="pause-label">RESUME</span>
            <span className="keycap">ESC</span>
          </button>

          <button className="pause-row" onClick={profile}>
            <span className="pause-label">
              {guestOnly ? (guestName ? 'EDIT PLAYER' : 'CREATE PLAYER') : me ? 'YOUR PROFILE' : 'BECOME VISIBLE'}
            </span>
            <span className="keycap">{me ? 'P' : 'V'}</span>
          </button>

          <button className="pause-row" onClick={openMap}>
            <span className="pause-label">MAP</span>
            <span className="keycap">M</span>
          </button>

          {canStatus && (
            <button
              className="pause-row"
              onClick={() => {
                setPaused(false)
                useGame.getState().setStatusOpen(true)
              }}
            >
              <span className="pause-label">{hasStatus ? 'YOUR GOAL' : 'SET YOUR GOAL'}</span>
              <span className="keycap">N</span>
            </button>
          )}

          {me?.status === 'approved' && (
            <button
              className="pause-row"
              onClick={() => {
                setPaused(false)
                useGame.getState().setInvitesOpen(true)
              }}
            >
              <span className="pause-label">YOUR INVITES</span>
              <span className="keycap">I</span>
            </button>
          )}

          {missions && (
            <button className="pause-row" onClick={() => useMissions.getState().setHidden(missions === 'hide')}>
              <span className="pause-label">{missions === 'hide' ? 'HIDE MISSIONS' : 'SHOW MISSIONS'}</span>
            </button>
          )}

          {!guestOnly && !signedIn && !combinedEntry && (
            <button className="pause-row" onClick={signIn}>
              <span className="pause-label">SIGN IN</span>
              <span className="keycap">L</span>
            </button>
          )}

          {fsMode === 'api' && (
            <button
              className="pause-row"
              onClick={() => {
                const entering = !isFullscreen()
                void toggleFullscreen()
                if (entering) resume()
              }}
            >
              <span className="pause-label">{fsOn ? 'EXIT FULL SCREEN' : 'FULL SCREEN'}</span>
            </button>
          )}
          {fsMode === 'homescreen' && (
            <>
              <button className={`pause-row${fsHelp ? ' pause-row--open' : ''}`} onClick={() => toggle('fs')} aria-expanded={fsHelp}>
                <span className="pause-label">FULL SCREEN</span>
                <span className="pause-caret">{fsHelp ? '▴' : '▾'}</span>
              </button>
              {fsHelp && (
                <div className="pause-controls pause-fs" data-section="fs">
                  <HomeScreenSteps />
                </div>
              )}
            </>
          )}

          <button className={`pause-row${sound ? ' pause-row--open' : ''}`} onClick={() => toggle('sound')} aria-expanded={sound}>
            <span className="pause-label">SOUND</span>
            <span className="pause-caret">{sound ? '▴' : '▾'}</span>
          </button>
          {sound && <SoundSettings />}

          {!isTouch && (
            <button className={`pause-row${controls ? ' pause-row--open' : ''}`} onClick={() => toggle('controls')} aria-expanded={controls}>
              <span className="pause-label">CONTROLS</span>
              <span className="pause-caret">{controls ? '▴' : '▾'}</span>
            </button>
          )}
          {controls && !isTouch && (
            <div className="pause-controls pause-keygrid" data-section="controls">
              {controlsFor({ member: me?.status === 'approved', hasProfile: !!me, signedIn, canStatus }).map(([ks, what]) => (
                <div key={what} className="pause-ctl">
                  <span className="pause-keys">
                    {ks.map((k) => (
                      <span key={k} className={`keycap${k.length > 1 ? ' keycap--wide' : ''}`}>
                        {k}
                      </span>
                    ))}
                  </span>
                  <span>{what}</span>
                </div>
              ))}
            </div>
          )}

          {signedIn && (
            <button className={`pause-row pause-row--danger${confirmOut ? ' pause-row--confirm' : ''}`} onClick={leave}>
              <span className="pause-label">{confirmOut ? 'CLICK AGAIN TO CONFIRM' : 'SIGN OUT'}</span>
              {confirmOut && <span className="pause-caret">YOU’LL BE INVISIBLE AGAIN</span>}
            </button>
          )}
        </div>

        <footer className="pause-foot">
          <span className="keycap">ESC</span> BACK TO THE CITY
          <span className="pause-legal">
            <a href="/privacy" target="_blank" rel="noopener">
              PRIVACY
            </a>{' '}
            ·{' '}
            <a href="/terms" target="_blank" rel="noopener">
              TERMS
            </a>
          </span>
        </footer>
      </div>
    </dialog>
  )
}

/** iPhone: no browser there can hide its bars, so the city goes full screen as a Home Screen web app. */
function HomeScreenSteps() {
  const browser = iphoneBrowser()
  return (
    <>
      <p>iPhone browsers can&rsquo;t hide their bars. Add the city to your home screen and it opens as its own app, without them:</p>
      <ol>
        {browser === 'chrome' ? (
          <li>
            Tap <b>Share</b> in the address bar, then <b>Add to Home Screen</b>.
          </li>
        ) : browser === 'safari' ? (
          <li>
            Tap <b>•••</b> or <b>Share</b>, then <b>Add to Home Screen</b>.
          </li>
        ) : (
          <li>
            Open this page in <b>Safari</b>, tap <b>Share</b>, then <b>Add to Home Screen</b>.
          </li>
        )}
        <li>
          Keep <b>Open as Web App</b> on, then tap <b>Add</b>.
        </li>
        <li>Open Singapore from your home screen.</li>
      </ol>
    </>
  )
}

function Slider({ label, k }: { label: string; k: 'master' | 'music' | 'sfx' }) {
  const v = useAudio((s) => s[k])
  const set = useAudio((s) => s.set)
  return (
    <label className="snd-row">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={v}
        onChange={(e) => set({ [k]: +e.target.value, muted: false })}
        style={{ ['--fill' as string]: `${v * 100}%` }}
        aria-label={label}
      />
      <b>{Math.round(v * 100)}</b>
    </label>
  )
}

function SoundSettings() {
  const muted = useAudio((s) => s.muted)
  const set = useAudio((s) => s.set)
  return (
    <div className="pause-controls snd" data-section="sound">
      <Slider label="MASTER" k="master" />
      <Slider label="MUSIC" k="music" />
      <Slider label="EFFECTS & CITY" k="sfx" />
      <button className={`cr-toggle snd-mute${muted ? ' cr-toggle--on' : ''}`} aria-pressed={muted} onClick={() => set({ muted: !muted })}>
        <span className="cr-switch" />
        <span>
          <b>MUTE ALL</b>
          <em>Or press Shift+M</em>
        </span>
      </button>
    </div>
  )
}
