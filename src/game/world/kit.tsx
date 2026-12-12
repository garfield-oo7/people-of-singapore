'use client'

import * as THREE from 'three'
import { createContext, useContext, useEffect, useMemo } from 'react'
import { C } from '@/lib/palette'
import { mat, texMat } from '../materials'
import { chamferBox, cyl, plane, rbox } from '../geometry'
import { isTouch } from '../device'
import { shutterTex, signTexture, useFontsReady, repeated, type SignSpec } from '../textures'

// The building kit (design.md §6.1). Every building in the district is
// assembled from these pieces, configured and placed by hand.

export type V3 = [number, number, number]

type BoxProps = {
  s: V3
  p?: V3
  r?: V3
  c?: string
  rough?: number
  metal?: number
  grade?: boolean
  radius?: number
  shadow?: boolean
  material?: THREE.Material
}

/**
 * Inside a <LiteKit> box, untextured pieces use the chamfered build of the same bevel (about a seventh of
 * the triangles), as they always do on touch: for a district dense with small street furniture.
 */
export const LiteKit = createContext(false)

export function Box({ s, p, r, c = C.WALL_WHITE, rough, metal, grade, radius, shadow = true, material }: BoxProps) {
  const lite = useContext(LiteKit) || isTouch
  return (
    <mesh
      geometry={lite && !material ? chamferBox(s[0], s[1], s[2], radius) : rbox(s[0], s[1], s[2], radius)}
      material={material ?? mat(c, { rough, metal, grade })}
      position={p}
      rotation={r}
      castShadow={shadow}
      receiveShadow
    />
  )
}

type CylProps = { rt: number; rb?: number; h: number; p?: V3; r?: V3; c: string; rough?: number; metal?: number; grade?: boolean; seg?: number; shadow?: boolean }

export function Cyl({ rt, rb, h, p, r, c, rough, metal, grade, seg, shadow = true }: CylProps) {
  return (
    <mesh
      geometry={cyl(rt, rb ?? rt, h, seg)}
      material={mat(c, { rough, metal, grade })}
      position={p}
      rotation={r}
      castShadow={shadow}
      receiveShadow
    />
  )
}

// ---------------------------------------------------------------------------

export function Door({ p, r, w = 1.1, h = 2.2, c = C.WOOD, frame = C.WALL_WHITE }: { p: V3; r?: V3; w?: number; h?: number; c?: string; frame?: string }) {
  return (
    <group position={p} rotation={r}>
      <Box s={[w, h, 0.08]} p={[0, h / 2, 0.04]} c={c} rough={0.7} />
      <Box s={[w * 0.36, h * 0.36, 0.04]} p={[-w * 0.2, h * 0.68, 0.09]} c={c} rough={0.7} shadow={false} />
      <Box s={[w * 0.36, h * 0.36, 0.04]} p={[w * 0.2, h * 0.68, 0.09]} c={c} rough={0.7} shadow={false} />
      <Box s={[w + 0.26, 0.13, 0.16]} p={[0, h + 0.065, 0.08]} c={frame} />
      <Box s={[0.13, h, 0.16]} p={[-w / 2 - 0.065, h / 2, 0.08]} c={frame} />
      <Box s={[0.13, h, 0.16]} p={[w / 2 + 0.065, h / 2, 0.08]} c={frame} />
    </group>
  )
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

type SignProps = { p: V3; r?: V3; w: number; h: number; spec: SignSpec; frame?: string; depth?: number; shadow?: boolean }

/** Hand-painted signboard: local script + English. */
export function Sign({ p, r, w, h, spec, frame = C.GRILLE, depth = 0.12, shadow = true }: SignProps) {
  useFontsReady()
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ map: signTexture(spec, w, h), roughness: 0.72 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spec.title, spec.zh, spec.sub, spec.bg, spec.fg, w, h],
  )
  useEffect(() => () => {
    material.map?.dispose()
    material.dispose()
  }, [material])
  return (
    <group position={p} rotation={r}>
      <Box s={[w + 0.14, h + 0.14, depth]} c={frame} rough={0.6} grade={false} shadow={shadow} />
      <mesh geometry={plane(w, h)} material={material} position={[0, 0, depth / 2 + 0.006]} receiveShadow />
    </group>
  )
}

/** Rolling shutter panel. */
export function Shutter({ p, w, h }: { p: V3; w: number; h: number }) {
  const m = texMat(`shutter|${h.toFixed(2)}`, () => repeated(shutterTex(), 1, h / 0.12), { rough: 0.55, metal: 0.35 })
  return <Box s={[w, h, 0.06]} p={p} material={m} />
}

// ---------------------------------------------------------------------------
// Rooftop + facade life
// ---------------------------------------------------------------------------

