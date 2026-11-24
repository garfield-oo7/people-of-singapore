'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import { decideBoot, GraphicsFallback, LegalLinks, rememberSlowOk, type Boot } from '@/game/hud/BootCheck'

// The boot screen shows the intro's title in the same spot, so it reads as one screen; it's also the page's
// text for search engines (the game itself is a canvas).
function BootScreen() {
  return (
    <div className="boot">
      <LegalLinks />
      <div className="intro-title">
        <div className="intro-kicker">PEOPLE OF</div>
        <h1>SINGAPORE</h1>
        <p>Walk the city. Meet the people who design it.</p>
      </div>
    </div>
  )
}

// WebGL world is client-only, and only loaded once the graphics check passes.
const Game = dynamic(() => import('@/game/Game'), { ssr: false, loading: BootScreen })

export default function GameClient() {
  const [boot, setBoot] = useState<Boot | 'check'>('check')
  useEffect(() => setBoot(decideBoot()), [])

  if (boot === 'check') return <BootScreen />
  if (boot === 'game') return <Game />
  return (
    <GraphicsFallback
      kind={boot}
      onEnter={() => {
        rememberSlowOk()
        setBoot('game')
      }}
    />
  )
}
