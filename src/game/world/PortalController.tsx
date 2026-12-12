'use client'

import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { active } from '../districts/active'
import { player } from '../people/bodies'
import { useGame } from '../store'

/**
 * Walk up to the portal → a "[E] TRAVEL" prompt appears (see Interaction.tsx); the
 * "WHERE TO?" picker only opens when you choose to.
 * If you were heading through the portal to someone or somewhere (a trip `via` another district),
 * you go straight through.
 */
const NEAR = 3.2 // prompt appears inside this…
const FAR = 3.9 // …and stays until you're past this (no flicker at the edge)

export function PortalController() {
  const district = useGame((s) => s.district)
  const armed = useRef(true)

  useEffect(() => {
    armed.current = false // you arrive standing next to it — step away first
  }, [district])

  useFrame(() => {
    const g = useGame.getState()
    const me = player.pos
    if (!me || g.phase !== 'play' || g.travel) return
    const p = active.def.portal
    const d = Math.hypot(me.x - p.x, me.z - p.z)

    const trip = g.trip
    // on the way to another district: arrived at the portal (or walked in yourself) → straight through
    if (trip?.via && (g.trackStage === 'found' || (armed.current && d < 1.0 && !g.portalOpen && !g.openId && !g.searchOpen && !g.statusOpen && !g.connectOpen && !g.invitesOpen && !g.profileOpen && !g.paused))) {
      armed.current = false
      // A district picked on the map ends the trip on arrival.
      g.startTravel(trip.via, trip.target.kind === 'portal' ? undefined : trip.target)
      return
    }
    // walked here for its own sake (Day Zero's CROSS OVER): offer WHERE TO?
    if (trip?.target.kind === 'portal' && g.trackStage === 'found') {
      g.stopTracking()
      g.setPortalOpen(true)
      return
    }
    if (d > 2.8) armed.current = true

    const near = g.nearPortal ? d < FAR : d < NEAR
    if (near !== g.nearPortal) g.setNearPortal(near)
  })

  return null
}
