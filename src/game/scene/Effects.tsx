'use client'

import { Bloom, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { C } from '@/lib/palette'
import { useEffect, useMemo, useState } from 'react'
import { flag, isTouch, profile, showQualityDebug, useDebugToggles, useQuality } from '../device'
import { Grade } from './grade'

type DesktopAOComponent = typeof import('./DesktopAO').default

// AO is desktop-only and code-split (touch devices never download it). It loads from an effect, not React.lazy:
// a lazy component would suspend the Suspense boundary that also gates the city's Ready signal, so a slow chunk
// blanked the city and a failed chunk crashed the page (P1a Sol review). Now the city renders without AO until
// the chunk arrives, and a failed chunk just leaves AO off until the next quality change retries it.
let desktopAO: Promise<DesktopAOComponent | null> | null = null
function loadDesktopAO() {
  desktopAO ??= import('./DesktopAO').then(
    (m) => m.default,
    () => {
      desktopAO = null
      return null
    },
  )
  return desktopAO
}

// design.md §7.2 — AO grounds everything; bloom only catches true light
// sources (high threshold); ACES; a light warm grade and vignette.
export function Effects() {
  const ao = profile(useQuality((s) => s.level)).ao
  const post = flag('post')
  const t = useDebugToggles()
  const dbg = showQualityDebug
  const grade = useMemo(() => new Grade(), [])
  const [DesktopAO, setDesktopAO] = useState<DesktopAOComponent | null>(null)
  useEffect(() => {
    if (!ao || DesktopAO) return
    let live = true
    void loadDesktopAO().then((component) => {
      if (live && component) setDesktopAO(() => component)
    })
    return () => {
      live = false
    }
  }, [ao, DesktopAO])
  if (post === 'off') return null
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {/* AO grounds the whole look; only the lowest adaptive step drops it */}
      {ao && DesktopAO ? <DesktopAO aoRadius={2.2} intensity={2.4} distanceFalloff={1.2} color={C.SHADOW_TINT} quality={ao} halfRes /> : <></>}
      {post === 'nobloom' || (dbg && !t.bloom) ? <></> : <Bloom luminanceThreshold={2.6} luminanceSmoothing={0.2} intensity={0.45} mipmapBlur />}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <primitive object={grade} />
      <Vignette offset={0.32} darkness={0.42} />
      {/* phones render at 2x, which already smooths edges; SMAA is a desktop cost */}
      {post === 'nosmaa' || (isTouch && post !== 'smaa') ? <></> : <SMAA />}
    </EffectComposer>
  )
}
