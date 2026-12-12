'use client'

import { MB } from './palette'
import * as T from 'three'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { lights } from '../../materials'
import { Portal } from '../../world/Portal'
import { DebugCam } from '../DebugCam'
import { Bay } from './Bay'
import { Merlion } from './Merlion'
import { cubFile, statueFile } from './merlionModels'
import { ModelBoundary } from '../../characters/ModelBoundary'
import { look } from '../../player/input'
import { player } from '../../people/bodies'
import { CUB, FOUNTAIN, MERLION_FACING, portal, spawn } from './layout'
import { Promenade } from './Promenade'
import { FrontageSigns } from './FrontageSigns'
import { buildSkyline, facade } from './skyline'

export function MarinaBayWorld() {
  const framed = useRef(false)
  const g = useMemo(buildSkyline, [])
  const glass = useRef<T.MeshStandardMaterial>(null!)
  const hotel = useRef<T.MeshStandardMaterial>(null!)
  const petals = useRef<T.MeshStandardMaterial>(null!)
  const deck = useRef<T.MeshStandardMaterial>(null!)
  const [map, mask] = useMemo(() => [facade(false), facade(true)], [])
  useEffect(() => () => {
    for (const geometry of Object.values(g)) geometry.dispose()
    map.dispose()
    mask.dispose()
  }, [g, map, mask])
  const scene = useThree((s) => s.scene)
  useLayoutEffect(() => {
    const fog = scene.fog
    if (!(fog instanceof T.Fog)) return
    const { near, far } = fog
    fog.near = 350
    fog.far = 2350
    return () => {
      fog.near = near
      fog.far = far
    }
  }, [scene])
  useFrame(() => {
    // The follow camera shares its look input between districts. Set the postcard
    // bearing once the player has landed, then immediately give control back.
    if (!framed.current && player.pos && Math.hypot(player.pos.x - spawn.x, player.pos.z - spawn.z) < 0.5) {
      look.pitch = -0.085
      look.yaw = spawn.face + Math.PI
      framed.current = true
    }
    glass.current.emissiveIntensity = lights.value * 0.5
    hotel.current.emissiveIntensity = lights.value * 1.35
    petals.current.emissiveIntensity = lights.value * 0.26
    deck.current.emissiveIntensity = lights.value * 2.1
  })
  return (
    <>
      <mesh geometry={g.plain} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.77} />
      </mesh>
      <mesh geometry={g.roofs} receiveShadow>
        <meshStandardMaterial vertexColors />
      </mesh>
      <mesh geometry={g.glass} receiveShadow>
        <meshStandardMaterial
          ref={glass}
          vertexColors
          map={map}
          emissive={MB.officeGlow}
          emissiveIntensity={0}
          emissiveMap={mask}
          roughness={0.59}
        />
      </mesh>
      <mesh geometry={g.hotel}>
        <meshStandardMaterial
          ref={hotel}
          vertexColors
          map={map}
          emissive={MB.hotelGlow}
          emissiveMap={mask}
          emissiveIntensity={0}
          roughness={0.52}
        />
      </mesh>
      <mesh geometry={g.petals}>
        <meshStandardMaterial ref={petals} vertexColors emissive={MB.lotusGlow} emissiveIntensity={0} roughness={0.74} />
      </mesh>
      <mesh geometry={g.glow}>
        <meshStandardMaterial ref={deck} vertexColors emissive={MB.deckGlow} emissiveIntensity={0} />
      </mesh>
      <mesh geometry={g.details}>
        <meshStandardMaterial vertexColors roughness={0.73} />
      </mesh>
      <Bay />
      <Promenade />
      <FrontageSigns />
      <Suspense fallback={null}>
        <ModelBoundary file={statueFile}>
          <Merlion position={[FOUNTAIN[0], 0.48, FOUNTAIN[1]]} facing={MERLION_FACING} />
        </ModelBoundary>
      </Suspense>
      <Suspense fallback={null}>
        <ModelBoundary file={cubFile}>
          <Merlion position={[CUB[0], 0, CUB[1]]} facing={MERLION_FACING + Math.PI} cub spout={false} />
        </ModelBoundary>
      </Suspense>
      <Portal pose={portal} />
      {process.env.NODE_ENV !== 'production' && <DebugCam />}
    </>
  )
}
