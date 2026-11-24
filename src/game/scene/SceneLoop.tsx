'use client'

import { useLayoutEffect, useState, useRef } from 'react'
import { Quaternion, Vector3 } from 'three'
import { useThree } from '@react-three/fiber'
import { PerformanceMonitor, useProgress } from '@react-three/drei'
import { frameBudget } from '../hud/FrameGraph'
import { flag, qualityPinned, useQuality } from '../device'
import { hasHeldInput, listenForInput } from '../player/input'
import { useGame } from '../store'
import { warmShaders } from './warmShaders'

const IDLE_MS = 1000 / 30
const SETTLE_MS = 350

export function SceneLoop() {
  const get = useThree((s) => s.get)
  const district = useGame((s) => s.district)
  const [monitor, setMonitor] = useState(false)
  const sampling = useRef(false)
  const flips = useRef(0)
  const epoch = useRef(performance.now())

  useLayoutEffect(() => {
    const { gl, scene, camera, advance } = get()
    const clockStart = epoch.current
    setMonitor(false)
    const pos = new Vector3()
    const rot = new Quaternion()
    let fov = 0
    const start = performance.now()
    let lastActive = start
    let nextIdleFrame = start
    let lastFrame = start
    let stopped = false
    let raf = 0
    let disposeWarmup: (() => void) | undefined
    const wake = () => { lastActive = performance.now() }
    const unlisten = listenForInput(wake)

    function frame(now: number) {
      raf = requestAnimationFrame(frame)
      const game = useGame.getState()
      if (game.district !== district) return
      const playing = game.phase === 'play' && !game.travel
      if (game.phase === 'intro' || game.travel || hasHeldInput() || game.trackStage === 'fly' || game.trackStage === 'hold' || game.trackStage === 'walk') lastActive = now
      const idle = now - lastActive >= SETTLE_MS && flag('budget') !== 'off'
      frameBudget.fps = idle ? 30 : 1000
      const watch = playing && !idle && !qualityPinned
      if (watch !== sampling.current) {
        sampling.current = watch
        setMonitor(watch)
      }
      if (idle && now + 1 < nextIdleFrame) return
      // Keep the deadline aligned through vsync jitter, without trying to catch up after a stall.
      nextIdleFrame = idle ? Math.max(nextIdleFrame + IDLE_MS, now) : now + IDLE_MS
      // R3F's manual clock takes seconds. Bring its clock up to date after a hidden tab or a compile.
      if (now - lastFrame > 100 || lastFrame === start) get().clock.elapsedTime = (now - clockStart - 16) / 1000
      lastFrame = now
      advance((now - clockStart) / 1000, false)
      const currentFov = 'fov' in camera ? Number(camera.fov) : 0
      if (camera.position.distanceToSquared(pos) > 1e-6 || 1 - Math.abs(camera.quaternion.dot(rot)) > 1e-8 || Math.abs(currentFov - fov) > 0.01) {
        lastActive = now
      }
      pos.copy(camera.position)
      rot.copy(camera.quaternion)
      fov = currentFov
      // The first covered frame also uploads textures and initializes the post stack.
      if (disposeWarmup) {
        disposeWarmup()
        disposeWarmup = undefined
      }
      if (!game.ready) game.setReady()
      if (game.travel?.stage === 'cover' && game.travel.to === district) game.setTravelStage('card')
    }

    async function prepare() {
      // The district's layout effects have merged the geometry. Give suspended models
      // a chance to commit after the loading manager becomes idle.
      let quietFrames = 0
      while (!stopped && quietFrames < 3 && performance.now() - start < 5000) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
        quietFrames = useProgress.getState().active ? 0 : quietFrames + 1
      }
      if (stopped) return
      try {
        disposeWarmup = await warmShaders(gl, scene, camera, flag('post') !== 'off')
      } catch (error) {
        console.warn('City shader warm-up failed', error)
      }
      if (stopped) disposeWarmup?.()
      else raf = requestAnimationFrame(frame)
    }

    if (useGame.getState().ready && useGame.getState().travel?.stage !== 'cover') raf = requestAnimationFrame(frame)
    else void prepare()
    return () => {
      stopped = true
      sampling.current = false
      frameBudget.fps = 1000
      cancelAnimationFrame(raf)
      disposeWarmup?.()
      unlisten()
    }
  }, [district, get])

  if (!monitor || qualityPinned) return null
  const step = (direction: -1 | 1) => {
    const quality = useQuality.getState()
    if (!sampling.current || quality.locked) return
    quality.step(direction)
    if (++flips.current > 2) quality.lock()
  }
  return (
    <PerformanceMonitor
      bounds={() => [32, 55]}
      onDecline={() => step(-1)}
      onIncline={() => step(1)}
      onChange={({ fps }) => {
        if (sampling.current) useQuality.getState().setFps(Math.round(fps))
      }}
    />
  )
}
