'use client'

import { useEffect, useRef, useState } from 'react'
import { DISTRICTS, DISTRICT_PHOTO, defaultDistrict, isRoomDistrict, sceneDistrict, type DistrictId } from '../districts/registry'
import { getPeople } from '../people/directory'
import { isTyping, requestLook } from '../player/input'
import { useGame } from '../store'
import { useNet } from '../net/useNet'
import { isMapOpen, useMap } from '../map/state'

type Game = ReturnType<typeof useGame.getState>

const travelBlocked = (g: Game) =>
  !!g.openId || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen || g.paused || g.portalOpen || !!g.travel || g.trackStage === 'fly' || g.trackStage === 'hold'

/**
 * Open WHERE TO? from the HUD (the TRAVEL button or T). A guided trip through another district's portal
 * stops first, so the portal can't send you off while the menu is up or after you close it.
 */
export function openTravel() {
  const g = useGame.getState()
  if (g.phase !== 'play' || travelBlocked(g) || isMapOpen()) return
  if (g.trip?.via) g.stopTracking()
  g.setPortalOpen(true)
}

export function TravelHud() {
  const hidden = useGame((g) => travelBlocked(g) && !g.portalOpen)
  const mapOpen = useMap((s) => s.open)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyT' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return
      openTravel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (hidden || mapOpen) return null
  return (
    <button
      className="slant hud-find hud-travel"
      aria-label="Travel to another district"
      aria-keyshortcuts="T"
      onClick={openTravel}
      onKeyDown={(e) => {
        if (e.repeat && e.key === 'Enter') e.preventDefault()
      }}
    >
      <span className="unslant">
        <span className="warp-ring" /> <span className="hud-travel-text">TRAVEL</span> <span className="keycap">T</span>
      </span>
    </button>
  )
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, KeyD: 1, KeyS: 1, ArrowLeft: -1, ArrowUp: -1, KeyA: -1, KeyW: -1 }

export function PortalPicker() {
  const open = useGame((s) => s.portalOpen)
  const here = useGame((s) => s.district)
  const setOpen = useGame((s) => s.setPortalOpen)
  const startTravel = useGame((s) => s.startTravel)
  const built = DISTRICTS.filter((d) => d.built)
  const soon = DISTRICTS.filter((d) => !d.built)
  const choices = built.filter((d) => d.id !== here)
  const liveCounts = useNet((s) => (s.status === 'live' ? s.cityCounts : null))
  const [sel, setSel] = useState(0)
  const dialog = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const cards = useRef<(HTMLButtonElement | null)[]>([])
  const opener = useRef<HTMLButtonElement>(null)

  const close = () => {
    setOpen(false)
    if (opener.current) opener.current.focus()
    else requestLook()
  }
  const go = (id: DistrictId) => {
    if (useGame.getState().portalOpen) startTravel(id)
  }

  useEffect(() => {
    if (open) {
      const focused = document.activeElement
      opener.current = focused instanceof HTMLButtonElement && focused.classList.contains('hud-travel') ? focused : null
    } else setSel(0)
  }, [open])

  // focus follows the selection, so Enter / Space is the focused card's own click
  useEffect(() => {
    if (open) (cards.current[sel] ?? closeBtn.current)?.focus()
  }, [open, sel])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault()
        return close()
      }
      if (e.code === 'Tab') return trapTab(e)
      const step = STEP[e.code]
      if (step) {
        e.preventDefault()
        const vertical = ['ArrowDown', 'ArrowUp', 'KeyW', 'KeyS'].includes(e.code)
        const current = cards.current[sel]
        // Move vertically to the nearest selectable card in the next row.
        // The current district is disabled and mobile uses a single column.
        if (vertical && current) {
          const next = cards.current.slice(0, choices.length)
            .map((card, i) => ({ card, i }))
            .filter(({ card }) => card && (card.offsetTop - current.offsetTop) * step > 0)
            .sort((a, b) => Math.abs(a.card!.offsetTop - current.offsetTop) - Math.abs(b.card!.offsetTop - current.offsetTop)
              || Math.abs(a.card!.offsetLeft - current.offsetLeft) - Math.abs(b.card!.offsetLeft - current.offsetLeft))[0]
          if (next) setSel(next.i)
        } else setSel((s) => Math.min(choices.length - 1, Math.max(0, s + step)))
        return
      }
      // Enter on a button inside the menu is that button's click; only Enter from outside it travels here
      if (e.code === 'Enter' && !e.repeat && !dialog.current?.contains(document.activeElement) && choices[sel]) {
        e.preventDefault()
        go(choices[sel].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const trapTab = (e: KeyboardEvent) => {
    if (!dialog.current) return
    const stops = [...dialog.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    if (!stops.length) return
    e.preventDefault()
    const i = stops.findIndex((el) => el === document.activeElement)
    stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus()
  }

  if (!open) return null

  const residents = new Map<DistrictId, number>()
  for (const person of getPeople()) {
    const id = sceneDistrict(person)
    residents.set(id, (residents.get(id) ?? 0) + 1)
  }

  return (
    <div className="find" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={dialog} className="find-card warp" role="dialog" aria-modal="true" aria-labelledby="warp-title">
        <header className="find-bar">
          <span className="find-tag" id="warp-title">
            <span className="warp-ring" /> WHERE TO?
          </span>
          <span className="find-count">
            TRAVEL · <span className="zh">传送门</span>
          </span>
          <button ref={closeBtn} className="find-esc warp-close" onClick={close} aria-label="Close and stay here">
            <span className="warp-close-x" aria-hidden="true">
              ✕
            </span>
            <span className="keycap">ESC</span>
          </button>
        </header>
        <div className="find-body warp-body">
          <div className="find-results warp-scroll">
            <div className="warp-grid">
              {built.map((d) => {
                const isHere = d.id === here
                const idx = choices.findIndex((c) => c.id === d.id)
                const n = residents.get(d.id) ?? 0
                const live = liveCounts?.[d.id]
                const photo = isRoomDistrict(d.id) ? DISTRICT_PHOTO[d.id] : null
                return (
                  <button
                    key={d.id}
                    ref={(el) => {
                      if (idx >= 0) cards.current[idx] = el
                    }}
                    className={`warp-tile${idx >= 0 && idx === sel ? ' warp-tile--sel' : ''}${isHere ? ' warp-tile--here' : ''}`}
                    style={{ ['--accent' as string]: d.accent }}
                    disabled={isHere}
                    aria-current={isHere ? 'location' : undefined}
                    onFocus={() => idx >= 0 && setSel(idx)}
                    onClick={() => !isHere && go(d.id)}
                  >
                    <span className="warp-photo">
                      {photo && (
                        // a missing photo leaves the district's colour behind it
                        <img src={photo} alt="" draggable={false} decoding="async" onError={(e) => (e.currentTarget.hidden = true)} />
                      )}
                      {isHere && <span className="warp-here">YOU ARE HERE</span>}
                    </span>
                    <span className="warp-info">
                      <span className="find-name">
                        {d.title} <span className="warp-zh">{d.zh}</span>
                      </span>
                      <span className="find-role">{d.identity}</span>
                      <span className="warp-meta">
                        <span className="find-place">
                          {n} DESIGNER{n === 1 ? '' : 'S'}
                        </span>
                        {live ? <b className="warp-live">{live} ONLINE</b> : null}
                      </span>
                    </span>
                    {!isHere && <span className="warp-tile-go">GO ▸</span>}
                  </button>
                )
              })}
            </div>
            {soon.length > 0 && (
              <div className="warp-later">
                <span className="find-label">COMING SOON</span>
                <ul className="warp-later-list">
                  {soon.map((d) => {
                    const n = residents.get(d.id) ?? 0
                    return (
                      <li key={d.id} style={{ ['--accent' as string]: d.accent }} title={n > 0 ? `${n} waiting · visiting ${defaultDistrict().name}` : undefined}>
                        <span className="warp-later-name">{d.title}</span> <span className="warp-zh">{d.zh}</span>
                        {n > 0 && <span className="warp-later-n">{n} waiting</span>}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
        <footer className="find-foot">
          <span>
            <span className="keycap">←</span>
            <span className="keycap">→</span> CHOOSE
          </span>
          <span>
            <span className="keycap keycap--wide">ENTER</span> TRAVEL
          </span>
          <span>
            <span className="keycap keycap--wide">ESC</span> STAY HERE
          </span>
        </footer>
      </div>
    </div>
  )
}
