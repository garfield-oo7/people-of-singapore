'use client'

import { useLayoutEffect, useRef } from 'react'
import { Quaternion, Scene, Vector3 } from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { frameBudget } from '../hud/FrameGraph'
import { flag, profile, qualityPinned, useQuality } from '../device'
import { hasHeldInput, listenForInput } from '../player/input'
import { useGame } from '../store'
import { createQualitySampler } from './qualitySampler'

const IDLE_MS = 1000 / 30
const SETTLE_MS = 350

export function SceneLoop() {
  const get = useThree((s) => s.get)
  const district = useGame((s) => s.district)
  const flips = useRef(0)
  const epoch = useRef(performance.now())

  // Lighting's frame callback has now run. Set the city's light counts before the
  // first shadow pass asks Three for its depth programs.
  const primed = useRef(false)
  useFrame(({ gl, scene, camera }) => {
    if (primed.current) return
    gl.compile(new Scene(), camera, scene)
    primed.current = true
  })

  useLayoutEffect(() => {
    const { camera, advance, clock, setDpr } = get()
    const canvas = get().gl.domElement
    const invalidateLights = () => { primed.current = false }
    invalidateLights()
    canvas.addEventListener('webglcontextrestored', invalidateLights)
    const clockStart = epoch.current
    const sampleQuality = createQualitySampler()
    const pos = new Vector3()
    const rot = new Quaternion()
    let fov = 0
    const start = performance.now()
    let lastActive = start
    let nextIdleFrame = start
    let resetClock = true
    let size = get().size
    let level = useQuality.getState().level
    let dpr = profile(level).dpr
    let raf = 0
    const wake = () => { lastActive = performance.now() }
    const unlisten = listenForInput(wake)
    const visibilityChanged = () => { resetClock = true }
    document.addEventListener('visibilitychange', visibilityChanged)

    function frame(now: number) {
      raf = requestAnimationFrame(frame)
      const game = useGame.getState()
      if (game.district !== district || document.hidden) return
      const playing = game.phase === 'play' && !game.travel
      if (game.phase === 'intro' || game.travel || hasHeldInput() || game.trackStage === 'fly' || game.trackStage === 'hold' || game.trackStage === 'walk') lastActive = now
      const idle = now - lastActive >= SETTLE_MS && flag('budget') !== 'off'
      frameBudget.fps = idle ? 30 : 1000
      const watch = playing && !idle && !qualityPinned && !document.hidden
      if (!watch) sampleQuality(null)
      if (idle && now + 1 < nextIdleFrame) return
      // Keep the deadline aligned through vsync jitter, without trying to catch up after a stall.
      nextIdleFrame = idle ? Math.max(nextIdleFrame + IDLE_MS, now) : now + IDLE_MS
      const state = get()
      const nextLevel = useQuality.getState().level
      if (size !== state.size || level !== nextLevel) {
        if (level !== nextLevel) invalidateLights()
        size = state.size
        level = nextLevel
        dpr = profile(level).dpr
      }
      // A DPR change clears the canvas. Resize only when this callback will draw into it.
      if (state.viewport.dpr !== dpr) setDpr(dpr)
      // R3F's manual clock takes seconds. Skip time spent in another tab;
      // visible frames retain their elapsed time up to each simulation's own step limit.
      const timestamp = (now - clockStart) / 1000
      if (resetClock) {
        clock.elapsedTime = timestamp - 0.016
        resetClock = false
      }
      advance(timestamp, false)
      if (watch && !useQuality.getState().locked) {
        const sample = sampleQuality(now)
        if (sample) {
          const quality = useQuality.getState()
          quality.setFps(sample.fps)
          if (sample.direction) {
            quality.step(sample.direction)
            if (++flips.current > 2) quality.lock()
          }
        }
      }
      const currentFov = 'fov' in camera ? Number(camera.fov) : 0
      if (camera.position.distanceToSquared(pos) > 1e-6 || 1 - Math.abs(camera.quaternion.dot(rot)) > 1e-8 || Math.abs(currentFov - fov) > 0.01) {
        lastActive = now
      }
      pos.copy(camera.position)
      rot.copy(camera.quaternion)
      fov = currentFov
      // Draw the destination under cover before starting the card timer.
      if (game.travel?.stage === 'cover' && game.travel.to === district) game.setTravelStage('card')
    }

    raf = requestAnimationFrame((now) => {
      const game = useGame.getState()
      if (game.ready) frame(now)
      else {
        game.setReady()
        raf = requestAnimationFrame(frame)
      }
    })
    return () => {
      frameBudget.fps = 1000
      cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextrestored', invalidateLights)
      document.removeEventListener('visibilitychange', visibilityChanged)
      unlisten()
    }
  }, [district, get])

  return null
}
