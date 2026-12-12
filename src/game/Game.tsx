'use client'

import './districts' // registers every built district (must load first)
import * as THREE from 'three'
import { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { Lighting } from './scene/Lighting'
import { daylight } from './scene/time'
import { Clouds, SkyDome } from './scene/Sky'
import { Effects } from './scene/Effects'
import { DistrictWorld, loadedDistrictScene, loadDistrictScene } from './world/DistrictWorld'
import { PortalController } from './world/PortalController'
import { PortalPicker } from './hud/PortalPicker'
import { Travel } from './hud/Travel'
import { Player } from './player/Player'
import { startAvatarPreloads } from './characters/Avatar'
import { preloadSignFonts } from './textures'
import { Nameplates, People } from './people/People'
import { requestLook, requestMacLook } from './player/input'
import { HUD } from './hud/HUD'
import { CityMap } from './map/CityMap'
import { Intro } from './hud/Intro'
import { Create } from './hud/Create'
import { Pause } from './hud/Pause'
import { YouCard, Toast } from './hud/YouCard'
import { StatusEditor } from './hud/StatusEditor'
import { ConnectArrival, Connections } from './hud/Connections'
import { Invites } from './hud/Invites'
import { ProfilePanel } from './hud/YouPanel'
import { Session } from './Session'
import { Net } from './net/Net'
import { LiveElsewhere } from './hud/LiveElsewhere'
import { Interaction } from './hud/Interaction'
import { Search } from './hud/Search'
import { Tracker } from './hud/Tracker'
import { Trail } from './world/Trail'
import { AudioDirector } from './audio/AudioDirector'
import { useGame } from './store'
import { isTablet, isTouch, profile, rendererCounters, showQualityDebug, useDebugToggles, useQuality, type DebugToggles } from './device'
import { DebugStats, FrameGraph, RenderStats } from './hud/FrameGraph'
import { SceneLoop } from './scene/SceneLoop'
import { TouchControls } from './hud/TouchControls'
import { GAME_GL } from './hud/BootCheck'

export default function Game() {
  const [initialDpr] = useState(() => profile(useQuality.getState().level).dpr)
  const district = useGame(s => s.district)
  const [resolved, setResolved] = useState<{ district: typeof district; scene: Awaited<ReturnType<typeof loadDistrictScene>> }>()
  const [failed, setFailed] = useState(false)
  const loaded = loadedDistrictScene(district) ?? (resolved?.district === district ? resolved.scene : undefined)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setFailed(false)
    let cancelled = false
    void loadDistrictScene(district).then(
      scene => { if (!cancelled) setResolved({ district, scene }) },
      () => { if (!cancelled) setFailed(true) },
    )
    return () => { cancelled = true }
  }, [district, attempt, loadDistrictScene])
  useEffect(() => {
    void preloadSignFonts()
    return startAvatarPreloads()
  }, [])
  return (
    <div
      className="game-root"
      onMouseDown={(e) => {
        // only the canvas grabs the mouse — HUD buttons must stay clickable
        if (!isTouch && e.button === 0 && !e.metaKey && e.target instanceof HTMLCanvasElement && e.target.closest('#game-world')) {
          requestLook({ x: e.clientX, y: e.clientY })
        }
      }}
      onClick={(e) => {
        if (!e.metaKey && !e.altKey && !e.ctrlKey && e.target instanceof HTMLCanvasElement && e.target.closest('#game-world')) {
          requestMacLook()
        }
      }}
    >
      {loaded && <Canvas
        id="game-world"
        frameloop="never"
        shadows={{ type: THREE.PCFShadowMap }}
        flat
        dpr={initialDpr}
        gl={GAME_GL}
        camera={{ fov: 56, near: 0.2, far: 1200, position: [40, 16, 30] }}
      >
        {/* starting colours of the hour; Lighting keeps them moving with the clock */}
        <color attach="background" args={[daylight.look.fog]} />
        <fog attach="fog" args={[daylight.look.fog, 85, 430]} />
        {rendererCounters && <RenderStats />}
        <Suspense fallback={null}>
          <SkyDome />
          <Clouds />
          <Lighting />
          <DistrictWorld scene={loaded} />
          <PortalController />
          <Player />
          <People />
          <Trail />
          <AudioDirector />
          <Effects />
          <SceneLoop />
        </Suspense>
      </Canvas>}
      {loaded && <Nameplates />}
      <HUD />
      {/* before Pause and the other panels: its capture-phase keys must run first */}
      <CityMap />
      {showQualityDebug && <QualityDebug />}
      <TouchControls />
      <Interaction />
      <Tracker />
      <Search />
      <PortalPicker />
      <Travel />
      <YouCard />
      <LiveElsewhere />
      <StatusEditor />
      <Connections />
      <ConnectArrival />
      <Invites />
      <ProfilePanel />
      <Create />
      <Pause />
      <Toast />
      <Session />
      <Net />
      <Intro retryScene={!loaded && failed ? () => { setFailed(false); setAttempt(n => n + 1) } : undefined} />
    </div>
  )
}

function QualityDebug() {
  const level = useQuality((s) => s.level)
  const locked = useQuality((s) => s.locked)
  const p = profile(level)
  const t = useDebugToggles()
  const keys: [keyof DebugToggles, string][] = [
    ['shadows', 'SHADOWS'],
    ['bloom', 'BLOOM'],
  ]
  return (
    <div className="quality-debug">
      <div className="qd-toggles">
        {keys.map(([k, label]) => (
          <button key={k} className={t[k] ? 'on' : ''} onClick={() => t.toggle(k)} onTouchStart={(e) => e.stopPropagation()}>
            {label}
          </button>
        ))}
      </div>
      {isTablet ? 'TABLET' : isTouch ? 'PHONE' : 'DESKTOP'} · Q{level} · DPR {p.dpr.toFixed(2)}/{typeof window !== 'undefined' ? window.devicePixelRatio : 1} · {typeof window !== 'undefined' ? ((window.innerWidth * window.innerHeight * p.dpr * p.dpr) / 1e6).toFixed(1) : 0}MP · AO {p.ao ?? 'off'}{locked ? ' · LOCKED' : ''}
      <FrameGraph />
      <DebugStats />
    </div>
  )
}
