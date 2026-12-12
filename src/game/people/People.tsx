'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { usePeople } from './directory'
import { sceneDistrict } from '../districts/registry'
import { useGame } from '../store'
import { Person } from './Person'
import { declutter, mountPlate } from './plates'
import { resetWanderBudget } from './wander'
import { useNet } from '../net/useNet'
import { useCallback } from 'react'
import { activeStatus } from '../status'
import { StatusBubble } from '../hud/StatusBubble'
import type { Profile } from './profiles'

function useDistrictPeople() {
  const district = useGame((s) => s.district)
  const live = useNet((s) => s.live)
  const online = useNet((s) => s.online)
  // the people who live in the loaded district (unless they're live somewhere else right now),
  // plus members from elsewhere who are live here
  const people = usePeople().filter((p) =>
    sceneDistrict(p) === district ? live.has(p.id) || !online[p.id] || online[p.id] === district : live.has(p.id),
  )
  return { district, people }
}

// Keep the labels in the HUD's React tree. A separate DOM root per avatar can
// outlive its container when the canvas suspends during travel.
export function Nameplates() {
  const { district, people } = useDistrictPeople()
  return (
    <div className="np-layer">
      {people.map(p => <Nameplate key={`${district}:${p.id}`} p={p} />)}
    </div>
  )
}

function Nameplate({ p }: { p: Profile }) {
  const plate = useCallback((el: HTMLDivElement | null) => {
    if (el) return mountPlate(p.id, el)
  }, [p.id])
  const status = activeStatus(p.status)
  const here = useNet((s) => s.live.has(p.id))
  return (
    <div ref={plate} className="np" data-lod="off">
      {p.openToWork && (
        <div className="np-open">
          <span className="np-dot" /> OPEN TO WORK
        </div>
      )}
      <div className="np-name">
        {here && <span className="np-online-dot" aria-label="Online" />}
        {p.name}
      </div>
      <div className="np-role">
        {p.role}
        {p.company && p.company !== 'Freelance' && p.company !== 'Solo' ? ` · ${p.company}` : ''}
      </div>
      {status && <StatusBubble s={status} />}
      <div className="np-caret" />
    </div>
  )
}

export function People() {
  const size = useThree((s) => s.size)
  const { district, people } = useDistrictPeople()
  // Runs after every <Person/> has posted its plate request this frame.
  useFrame(() => {
    declutter(size.width, size.height)
    resetWanderBudget()
  })
  return (
    <>
      {people.map((p) => (
        <Person key={`${district}:${p.id}`} p={p} />
      ))}
    </>
  )
}
