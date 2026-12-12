'use client'

import { applyProps, useThree } from '@react-three/fiber'
import { groupPasses, useDispose } from '@react-three/postprocessing'
import { createElement, useLayoutEffect, useMemo } from 'react'
import { N8AOPostPass } from 'n8ao'
import { C } from '@/lib/palette'

export class CityAOPass extends N8AOPostPass {
  override render(...args: Parameters<N8AOPostPass['render']>) {
    // The opaque pass already drew the complete shadow map. Neither transparency
    // pass should replace it with shadows from just the visible subset.
    const previous = this.scene.matrixWorldAutoUpdate
    const shadows = args[0].shadowMap
    const { autoUpdate, needsUpdate } = shadows
    this.scene.matrixWorldAutoUpdate = false
    shadows.autoUpdate = shadows.needsUpdate = false
    try {
      super.render(...args)
    } finally {
      shadows.autoUpdate = autoUpdate
      shadows.needsUpdate = needsUpdate
      this.scene.matrixWorldAutoUpdate = previous
    }
  }
}

export default function DesktopAO({ quality }: { quality: 'medium' | 'performance' }) {
  const { camera, scene, invalidate } = useThree()
  const pass = useMemo(() => {
    const instance = new CityAOPass(scene, camera)
    groupPasses.add(instance)
    return instance
  }, [camera, scene])
  useDispose(pass)
  useLayoutEffect(() => {
    applyProps(pass.configuration, {
      color: C.SHADOW_TINT,
      aoRadius: 2.2,
      distanceFalloff: 1.2,
      intensity: 2.4,
      denoiseSamples: 4,
      halfRes: true,
    })
  }, [pass])
  useLayoutEffect(() => {
    pass.setQualityMode(quality === 'medium' ? 'Medium' : 'Performance')
    invalidate()
  }, [pass, quality, invalidate])
  return createElement('primitive', { object: pass })
}
