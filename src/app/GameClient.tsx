'use client'

import dynamic from 'next/dynamic'
import { preloadSignFonts } from '@/game/signFonts'
import { useEffect, useState } from 'react'
import { decideBoot, GraphicsFallback, LegalLinks, rememberSlowOk, type Boot } from '@/game/hud/BootCheck'

// The boot screen shows the intro's title in the same spot, so it reads as one screen; it's also the page's
// text for search engines (the game itself is a canvas).
function BootScreen({ failed = false }: { failed?: boolean }) {
  return (
    <div className="boot">
      <LegalLinks />
      <div className="intro-title">
        <div className="intro-kicker">PEOPLE OF</div>
        <h1>SINGAPORE</h1>
        {failed
          ? <p role="alert">The city couldn’t load. Check your connection and try again.</p>
          : <p>Walk the city. Meet the people who design it.</p>}
      </div>
      {failed && (
        <div className="intro-cta">
          <button className="btn-primary slant" onClick={() => location.reload()} autoFocus>
            <span className="unslant">RELOAD CITY ▸</span>
          </button>
        </div>
      )}
    </div>
  )
}

// WebGL world is client-only, and only loaded once the graphics check passes.
const Game = dynamic(() => import('@/game/Game').catch(() => () => <BootScreen failed />), {
  ssr: false,
  loading: () => <BootScreen />,
})

export default function GameClient() {
  const [boot, setBoot] = useState<Boot | 'check'>('check')
  useEffect(() => setBoot(decideBoot()), [])

  // Fetch the canvas lettering alongside the 3D bundle, after the graphics check.
  useEffect(() => {
    if (boot === 'game') void preloadSignFonts()
  }, [boot])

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
