'use client'

import { freePointerLook } from '../device'

import { useEffect } from 'react'
import { useGame } from '../store'
import { refreshDirectory, useDirectory } from '../people/directory'
import { useMap } from '../map/state'
import { GoalNudge } from './GoalNudge'
import { freshReads } from './fresh'
import { districtInfo } from '../districts/registry'
import { ConnectHud } from './Connections'
import { InvitesHud } from './Invites'
import { Missions } from './Missions'
import { useClock } from '../scene/time'
import { clockText, phaseAt } from '../scene/daylight'
import { Minimap } from '../map/Minimap'
import { TravelHud } from './PortalPicker'
import { Nearby } from './Nearby'
import { requestMacLook } from '../player/input'

function useFreshPeople() {
  useEffect(() => {
    const fresh = freshReads(
      () => void refreshDirectory(),
      () => useGame.getState().searchOpen || useMap.getState().open,
    )
    const offFind = useGame.subscribe((s, p) => s.searchOpen && !p.searchOpen && fresh.opened())
    const offMap = useMap.subscribe((s, p) => s.open && !p.open && fresh.opened())
    return () => {
      offFind()
      offMap()
      fresh.stop()
    }
  }, [])
}

function Keycap({ k, wide }: { k: string; wide?: boolean }) {
  return <span className={`keycap${wide ? ' keycap--wide' : ''}`}>{k}</span>
}

/** In-game HUD (design.md §10.4) — minimal; the world is the hero. */
export function HUD() {
  const phase = useGame((s) => s.phase)
  const memberKey = useDirectory((s) => s.userId) ?? 'guest'
  const landmark = useGame((s) => s.landmark)
  const locked = useGame((s) => s.pointerLocked)
  const talking = useGame((s) => !!s.openId || s.searchOpen || s.paused || s.connectOpen || s.statusOpen || s.invitesOpen || s.profileOpen)
  const district = useGame((s) => s.district)
  const info = districtInfo(district)
  // Singapore's time, the same clock the light runs on
  const hour = useClock((s) => s.hour)
  useFreshPeople()

  if (phase !== 'play') return null

  return (
    <div className="hud">
      <div className="hud-location">
        <div className="slant panel">
          <div className="unslant">
            <div className="hud-city">SINGAPORE</div>
            <div className="hud-district">{info.title}</div>
          </div>
        </div>
        <div key={landmark} className="slant hud-landmark">
          <span className="unslant">{landmark}</span>
        </div>
        <Missions />
      </div>

      <div className="hud-status">
        <div className="hud-find-row">
          <InvitesHud key={`invites-${memberKey}`} />
          <ConnectHud key={`connections-${memberKey}`} />
          {/* touch: the magnifier alone (globals.css), so the top-right row fits a phone */}
          <button className="slant hud-find" aria-label="Find someone" onClick={() => useGame.getState().setSearch(true)}>
            <span className="unslant">
              <span className="find-glass" /> <span className="hud-find-text">FIND SOMEONE</span> <span className="keycap">F</span>
            </span>
          </button>
        </div>
        <TravelHud />
        <Nearby key={memberKey} />
        <div className="slant hud-weather" title="Time in Singapore">
          <span className="unslant">
            {phaseAt(hour) === 'night' ? '☾' : '☀'} {clockText(hour)}
          </span>
        </div>
      </div>

      <div className={`hud-keys${talking ? ' hud-keys--hidden' : ''}`}>
        <div className="hud-key">
          <Keycap k="WASD" wide /> MOVE
        </div>
        <div className="hud-key hud-key--look-run">
          <Keycap k="SHIFT" wide /> RUN
        </div>
        <div className="hud-key hud-key--look-run">
          <Keycap k="MOUSE" wide /> LOOK
        </div>
        <div className="hud-key">
          <Keycap k="E" /> INTERACT
        </div>
        <div className="hud-key hud-key--hud-shortcut">
          <Keycap k="F" /> FIND
        </div>
        <div className="hud-key hud-key--hud-shortcut">
          <Keycap k="M" /> MAP
        </div>
        <div className="hud-key hud-key--hud-shortcut">
          <Keycap k="T" /> TRAVEL
        </div>
        <div className="hud-key">
          <Keycap k="ESC" wide /> {freePointerLook && locked ? 'RELEASE CURSOR' : 'PAUSE'}
        </div>
      </div>

      <Minimap hidden={talking} />

      <GoalNudge />

      {/* the districts are built from OpenStreetMap: ODbL asks for credit where people see the map */}
      <a className="hud-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        © OpenStreetMap contributors
      </a>

      {!locked && !talking && (freePointerLook ? (
        <button type="button" className="hud-hint slant" onClick={requestMacLook}>
          <span className="unslant">START MOUSE LOOK</span>
        </button>
      ) : (
        <div className="hud-hint slant"><span className="unslant">CLICK TO LOOK AROUND</span></div>
      ))}
    </div>
  )
}
