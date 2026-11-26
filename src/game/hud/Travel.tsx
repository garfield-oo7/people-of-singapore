'use client'

import { useEffect } from 'react'
import { districtInfo, sceneDistrict } from '../districts/registry'
import { getPeople } from '../people/directory'
import { requestLook } from '../player/input'
import { useGame } from '../store'
import { goTo } from '../travel/goTo'
import { loadDistrictScene } from '../world/DistrictWorld'

// panels: 0.6s each, staggered 0.05s → fully closed at ~0.8s. Swap only once they all are.
const COVER = 900
const ARRIVAL_TIMEOUT = 15_000
const CARD = 1200 // on-screen time AFTER the new district has finished loading
const REVEAL = 900

/**
 * Portal travel (design.md §14): slanted panels wipe in, the destination's
 * title card holds while the new district loads behind it, then the panels
 * wipe away. The card IS the loading screen.
 */
export function Travel() {
  const travel = useGame((s) => s.travel)
  const setTravelStage = useGame((s) => s.setTravelStage)

  useEffect(() => {
    if (!travel) return
    const g = useGame.getState()
    let id: ReturnType<typeof setTimeout>
    if (travel.stage === 'cover') {
      let raf = 0
      const from = g.district
      const fail = () => {
        const current = useGame.getState()
        if (current.travel !== travel) return
        if (current.district !== from) g.setDistrict(from)
        setTravelStage(null)
        g.showToast('COULD NOT LOAD DISTRICT. TRY AGAIN.', 'bad')
      }
      const deadline = setTimeout(fail, ARRIVAL_TIMEOUT)
      const download = loadDistrictScene(travel.to).then(() => true, () => false)
      id = setTimeout(() => {
        // Paint the closed panels before the swap. SceneLoop advances to the card after the first draw.
        raf = requestAnimationFrame(() => {
          raf = requestAnimationFrame(async () => {
            const ready = await download
            if (useGame.getState().travel !== travel) return
            if (ready) g.setDistrict(travel.to)
            else fail()
          })
        })
      }, COVER)
      return () => {
        clearTimeout(id)
        clearTimeout(deadline)
        cancelAnimationFrame(raf)
      }
    } else if (travel.stage === 'card') {
      // the swap just committed (that's the heavy frame); count the card's time from the next painted frame
      let raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          id = setTimeout(() => setTravelStage('reveal'), CARD)
        })
      })
      return () => {
        cancelAnimationFrame(raf)
        clearTimeout(id)
      }
    }
    else
      id = setTimeout(() => {
        setTravelStage(null)
        requestLook()
        if (travel.then) goTo(travel.then)
        else useGame.getState().showToast(`WELCOME TO ${districtInfo(travel.to).title}`, 'info')
      }, REVEAL + (travel.then ? 350 : 0))
    return () => clearTimeout(id)
  }, [travel, setTravelStage])

  if (!travel) return null
  const d = districtInfo(travel.to)
  const n = getPeople().filter((p) => sceneDistrict(p) === d.id).length
  return (
    <div className={`warp-overlay warp-overlay--${travel.stage}`} style={{ ['--accent' as string]: d.accent }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="warp-panel" style={{ ['--i' as string]: i }} />
      ))}
      <div className="warp-card">
        <div className="warp-card-kicker">ARRIVING IN</div>
        <div className="warp-card-title">{d.title}</div>
        <div className="warp-card-zh">{d.zh}</div>
        <div className="warp-card-id">{d.identity}</div>
        <div className="warp-card-n">
          <span className="np-dot" /> {n === 1 ? '1 PERSON LIVES' : `${n} PEOPLE LIVE`} HERE
        </div>
        <div className="warp-card-load" />
      </div>
    </div>
  )
}
