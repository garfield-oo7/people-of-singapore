'use client'

import { useEffect, useRef } from 'react'
import { player } from '../people/bodies'
import { getPeople } from '../people/directory'
import { isTyping } from '../player/input'
import { useGame } from '../store'
import type { TravelTarget } from '../travel/target'
import { bannerTag, legEnd, skipStage } from '../travel/trip'

/** Who or what a trip is headed to, as the banner names it. */
function nameOf(t: TravelTarget): string | undefined {
  if (t.kind === 'portal') return 'THE PORTAL'
  if (t.kind === 'place') return t.place.name
  return getPeople().find((p) => p.id === t.id)?.name
}

/** The walk-to banner: where you're heading, how far, and how to skip, take over or stop. */
export function Tracker() {
  const trip = useGame((s) => s.trip)
  const stage = useGame((s) => s.trackStage)
  const stopTracking = useGame((s) => s.stopTracking)
  const dist = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!trip) return
    let raf = 0
    let lastNode: HTMLSpanElement | null = null
    let lastMetres: number | undefined
    const loop = () => {
      const b = legEnd(trip)
      const me = player.pos
      const node = dist.current
      if (b && me && node) {
        const metres = Math.round(Math.hypot(b.x - me.x, b.z - me.z))
        if (node !== lastNode || metres !== lastMetres) {
          node.textContent = `${metres}m`
          lastNode = node
          lastMetres = metres
        }
      }
      raf = requestAnimationFrame(loop)
    }
    loop()
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return
      if (e.code === 'KeyX') stopTracking()
      // skip the fly-over with any movement key
      const g = useGame.getState()
      if (g.trackStage && /^(Key[WASD]|Arrow|Space|Escape)/.test(e.code) && skipStage(g.trackStage) !== g.trackStage) g.setTrackStage(skipStage(g.trackStage))
    }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
    }
  }, [trip, stage, stopTracking])

  const name = trip && nameOf(trip.target)
  if (!trip || !stage || !name) return null
  const found = stage === 'found'
  return (
    <div className={`tracker slant${found ? ' tracker--found' : ''}`} key={`${name}-${found}`}>
      <span className="unslant tracker-body">
        <span className="tracker-tag">{bannerTag(trip, stage)}</span>
        <span className="tracker-name">{name}</span>
        {!found && <span className="tracker-dist" ref={dist} />}
        {!found && (
          <span className="tracker-hint">
            {stage === 'walk' ? (
              <>
                <span className="keycap keycap--wide">WASD</span> TAKE OVER · <span className="keycap">X</span> STOP
              </>
            ) : (
              <>
                <span className="keycap keycap--wide">WASD</span> SKIP
              </>
            )}
          </span>
        )}
        {!found && (
          // phones have no X key: tap to stop being guided
          <button className="tracker-stop" onClick={stopTracking} aria-label="Stop">
            ✕
          </button>
        )}
      </span>
    </div>
  )
}
