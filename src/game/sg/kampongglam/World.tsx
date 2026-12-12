'use client'

import { useEffect, useMemo } from 'react'
import { lampMat, roomGlassMat } from '../../materials'
import { Portal } from '../../world/Portal'
import { StaticMerge } from '../../world/StaticMerge'
import { StreetPalm } from '../tanjongpagar/Street'
import { RainTree } from '../../world/Trees'
import { Box, LiteKit } from '../../world/kit'
import { ShopSigns } from '../heritage/ShopSigns'
import { LampPools, NightLights, SignBoard, SignGlow } from '../kit'
import { benches, lamps, portal, shops, terraces, trees } from './layout'
import { Mosque } from './Mosque'
import { paint as p } from './palette'
import { buildPaving, buildTerrace } from './streets'

const plates = [
  { name: 'BUSSORAH STREET', x: -11, z: 92.15, yaw: 0 },
  { name: 'BUSSORAH STREET', x: -11, z: 9.85, yaw: Math.PI },
  { name: 'BAGHDAD STREET', x: 11, z: 94.15, yaw: 0 },
  { name: 'MUSCAT STREET', x: -24, z: 9.85, yaw: Math.PI },
  { name: 'ARAB STREET', x: -74, z: 96.15, yaw: 0 },
  { name: 'HAJI LANE', x: -94, z: 101.15, yaw: 0 },
  { name: 'HAJI LANE', x: -94, z: 108.85, yaw: Math.PI },
]

// Continue the streets beyond the walkable window. The annexe sits east of the
// mosque and taller blocks line the other side of Beach Road in the distance.
const backdrop = [
  [27, -40, 22, 9, 26],
  [-56, -24, 19, 10, 32],
  [-101, 236, 41, 16, 20],
  [-53, 233, 54, 23, 26],
  [-6, 232, 38, 20, 27],
  [80, 104, 18, 10, 48],
  [-102, -69, 75, 14, 16],
]

function Backdrop() {
  return (
    <>
      {backdrop.map(([x, z, w, h, d], i) => (
        <group key={i} position={[x, 0, z]}>
          <Box s={[w, h, d]} p={[0, h / 2, 0]} c={i % 2 ? p.sandstone : p.limewash} shadow={false} />
          <Box s={[w + 1, 0.85, d + 1]} p={[0, h, 0]} c={p.brick} shadow={false} />
          {Array.from({ length: Math.floor(h / 4) }, (_, j) => (
            <Box key={j} s={[w + 0.08, 1.65, d + 0.08]} p={[0, h - 2.35 - j * 4, 0]} c={p.glass} shadow={false} />
          ))}
        </group>
      ))}
      {[-65, -49, -39, 12, 28, 39].map((x, i) => (
        <RainTree key={x} p={[x, 0, -12 - (i % 3) * 4]} s={1.1} seed={212 + i} detail={1} shadow={false} />
      ))}
    </>
  )
}

function StreetFurniture() {
  return (
    <>
      <ShopSigns shops={shops} />
      {plates.map(({ name, x, z, yaw }) => (
        <SignBoard
          key={z + name}
          spec={{ en: name, style: 'plate', fg: p.limewash, bg: p.jade }}
          p={[x, 3.15, z]}
          r={[0, yaw, 0]}
          w={4.1}
          h={0.8}
          frame={p.limewash}
        />
      ))}
      {benches.map(({ x, z, w, h, yaw }) => (
        <group key={z} position={[x, 0, z]} rotation-y={yaw}>
          <Box s={[w, 0.1, 0.6]} p={[0, h - 0.05, 0]} c={p.wood} />
          <Box s={[w, 0.32, 0.08]} p={[0, 0.78, -0.27]} c={p.wood} />
          {[-0.74, 0.74].map((u) => (
            <Box key={u} s={[0.095, 0.86, 0.56]} p={[u, 0.43, 0]} c={p.iron} />
          ))}
        </group>
      ))}
      {lamps.map(([x, z]) => (
        <group key={x + ',' + z} position={[x, 0, z]}>
          <Box s={[0.15, 3.35, 0.15]} p={[0, 1.675, 0]} c={p.iron} />
          <Box s={[0.38, 0.5, 0.38]} p={[0, 0.25, 0]} c={p.iron} />
          <Box s={[0.49, 0.12, 0.49]} p={[0, 3.35, 0]} c={p.iron} />
          <Box s={[0.37, 0.59, 0.37]} p={[0, 3.69, 0]} material={lampMat()} />
          <Box s={[0.59, 0.12, 0.59]} p={[0, 4.01, 0]} c={p.iron} />
          <Box s={[0.25, 0.2, 0.25]} p={[0, 4.16, 0]} c={p.ochre} />
        </group>
      ))}
      {trees.map(({ x, z }, i) => (
        (z < 0 || (Math.abs(x) === 5 && z < 40))
          ? <group key={i} position={[x, -0.34, z]} scale={1.14}><StreetPalm /></group>
          : <RainTree key={i} p={[x, 0, z]} s={0.72 + (i % 3) * 0.06} seed={101 + i} detail={1} />
      ))}
    </>
  )
}

export function KampongGlamWorld() {
  const pavement = useMemo(buildPaving, [])
  const blocks = useMemo(() => terraces.map(buildTerrace), [])
  useEffect(
    () => () => {
      pavement.dispose()
      for (const { masonry, glass } of blocks) {
        masonry.dispose()
        glass.dispose()
      }
    },
    [pavement, blocks],
  )
  return (
    <>
      <mesh geometry={pavement} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </mesh>
      {blocks.map(({ masonry, glass }, i) => (
        <group key={i}>
          <mesh geometry={masonry} castShadow receiveShadow>
            <meshStandardMaterial vertexColors roughness={0.88} />
          </mesh>
          <mesh geometry={glass} material={roomGlassMat('warm')} />
        </group>
      ))}
      <NightLights />
      <SignGlow />
      <LampPools at={lamps} r={4.35} />
      <LiteKit.Provider value>
        <StaticMerge chunkSize={85}>
          <Mosque />
          <Backdrop />
          <StreetFurniture />
        </StaticMerge>
      </LiteKit.Provider>
      <Portal pose={portal} />
    </>
  )
}
