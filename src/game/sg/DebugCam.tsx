'use client'

import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'

/**
 * Dev aid for screenshots: `?cam=x,y,z,tx,ty,tz` pins the camera (applied just before each render,
 * after the follow camera has moved). Does nothing without the parameter; rendered only in development.
 */
export function DebugCam() {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('cam')
    const v = raw?.split(',').map(Number)
    if (!v || v.length !== 6 || v.some((n) => !Number.isFinite(n))) return
    const prev = scene.onBeforeRender
    scene.onBeforeRender = (...args) => {
      const camera = args[2]
      camera.position.set(v[0], v[1], v[2])
      camera.lookAt(v[3], v[4], v[5])
      camera.updateMatrixWorld()
      prev.apply(scene, args)
    }
    return () => {
      scene.onBeforeRender = prev
    }
  }, [scene])
  return null
}
