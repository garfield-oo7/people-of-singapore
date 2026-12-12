'use client'

import { useEffect, useMemo } from 'react'
import { lampMat } from '../../materials'
import { LagoonWater } from './LagoonWater'
import { rng } from '../../textures'
import { Portal } from '../../world/Portal'
import { StaticMerge } from '../../world/StaticMerge'
import { RainTree } from '../../world/Trees'
import { Box, LiteKit, type V3 } from '../../world/kit'
import { cap, Geo, ribbon, walls } from '../build'
import { LampPools, NightLights, SignBoard, SignGlow } from '../kit'
import type { Pt } from '../osm'
import { StreetPalm } from '../tanjongpagar/Street'
import { beachShop, benches, deckY, groves, island, lamps, mainland, paths, portal, sandY, shopBeach, shore, signs, trees } from './layout'
import { beach as p } from './palette'
import { buildStructures } from './structures'

function buildBeach() {
  const g = new Geo()
  const rand = rng(88)
  cap(g.color(p.sand), mainland, sandY)
  cap(g, island, sandY)
  walls(g.color(p.wetSand), mainland.slice().reverse(), -0.4, () => sandY)
  walls(g, island, -0.4, () => sandY)
  const edge: Pt[] = [...island, island[0]]
  for (const coast of [shore, edge]) {
    ribbon(g.color(p.foam), coast, 2.2, 0.045)
    ribbon(g.color(p.wetSand), coast, 1.1, 0.085)
  }
  cap(
    g.color(p.grass),
    [
      [-166, -30],
      [shopBeach.left, -30],
      [shopBeach.left, shopBeach.back],
      [shopBeach.right, shopBeach.back],
      [shopBeach.right, -30],
      [155, -30],
      [155, -180],
      [-166, -180],
    ],
    sandY + 0.003,
  )
  for (const { pts, width } of paths.slice(1)) {
    ribbon(g.color(p.wetSand), pts, width + 0.18, sandY + 0.006)
    ribbon(g.color(p.trail), pts, width, sandY + 0.012)
  }
  cap(
    g.color(p.trail),
    Array.from({ length: 32 }, (_, i) => [portal.x + 7.2 * Math.cos((i * Math.PI) / 16), portal.z + 7.2 * Math.sin((i * Math.PI) / 16)]),
    sandY + 0.018,
  )
  // The seaward side of the islet is armoured with granite.
  for (let i = 1; i < edge.length; i++) {
    const [ax, az] = edge[i - 1],
      [bx, bz] = edge[i]
    if (az < 92 && bz < 92) continue
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.25)
    for (let j = 0; j < n; j++) {
      const x = ax + ((bx - ax) * j) / n,
        z = az + ((bz - az) * j) / n + rand() * 0.75
      const r = 0.55 + rand() * 0.78,
        y = 0.35 + rand() * 0.67
      g.color(p.stones[Math.floor(rand() * 4)])
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3,
          b = ((k + 1) * Math.PI) / 3
        g.tri([x + r * Math.cos(a), 0, z + r * Math.sin(a)], [x + r * Math.cos(b), 0, z + r * Math.sin(b)], [x + 0.25, y, z], [0, 1, 0])
      }
    }
  }
  // Low, irregular beds and pandan leaves under the tree canopy.
  for (const { x, z } of groves) {
    const bed: Pt[] = Array.from({ length: 15 }, (_, i) => {
      const a = (i * 2 * Math.PI) / 15,
        r = 2.6 + rand() * 1.5
      return [x + r * Math.cos(a), z + r * Math.sin(a)]
    })
    cap(g.color(p.grassDark), bed, sandY + 0.01)
    for (let j = 0; j < 11; j++) {
      const a = j * 2.4,
        r = rand() * 1.7 + 0.4
      const ax = x + r * Math.cos(a),
        az = z + r * Math.sin(a)
      for (let k = 0; k < 14; k++) {
        const t = k * 2.4,
          radius = 0.38 + rand() * 0.9
        const tip: V3 = [ax + radius * Math.cos(t), 0.7 + rand() * 1.44, az + radius * Math.sin(t)]
        const right: V3 = [ax + 0.5 * Math.cos(t + 0.58), 0.46, az + 0.5 * Math.sin(t + 0.58)]
        const left: V3 = [ax + 0.5 * Math.cos(t - 0.58), 0.46, az + 0.5 * Math.sin(t - 0.58)]
        g.color(p.leaf[k % 4]).tri(left, right, tip, [0, 1, 0])
        g.tri(right, left, tip, [0, -1, 0])
      }
    }
  }
  return g.build()
}

function BeachShop() {
  const { x, z, w, d, height, name } = beachShop
  const frame = p.shopFrame
  return (
    <group position={[x, sandY, z]}>
      <Box s={[w, height - 0.3, d]} p={[0, (height - 0.3) / 2, 0]} c={frame} />
      <Box s={[w + 0.6, 0.3, d + 1.2]} p={[0, height - 0.15, 0.3]} c={frame} />
      <group position-z={d / 2}>
        <Box s={[w - 0.4, 2.85, 0.09]} p={[0, 1.5, 0.04]} c={p.shopGlass} />
        {[-4.5, -2, 0, 2, 4.5].map(dx => (
          <Box key={dx} s={[0.12, 3, 0.12]} p={[dx, 1.5, 0.09]} c={frame} />
        ))}
        {[p.orange, p.red, p.green].map((color, i) => (
          <Box key={color} s={[w, 0.15, 0.16]} p={[0, 3.4 - i * 0.17, 0.08]} c={color} />
        ))}
        <SignBoard spec={{ en: name, style: 'fascia', fg: p.shopSign, bg: p.ivory }}
          w={4.8} h={1.12} p={[0, height + 0.46, 0.42]} frame={frame} />
      </group>
    </group>
  )
}

function Furniture() {
  return (
    <>
      {benches.map(({ x, z, w, h }) => (
        <group key={x} position={[x, sandY, z]}>
          <Box s={[w, 0.1, 0.6]} p={[0, h - 0.05, 0]} c={p.beam} />
          <Box s={[w, 0.34, 0.08]} p={[0, 0.74, -0.27]} c={p.beam} />
          {[-0.7, 0.7].map((dx) => (
            <Box key={dx} s={[0.11, 0.85, 0.5]} p={[dx, 0.425, 0]} c={p.timber} />
          ))}
        </group>
      ))}
      {Array.from({ length: 11 }, (_, i) => 8 + i * 7.2).map((z) => (
        <group key={z}>
          {[-1.48, 1.48].map((x) => (
            <Box key={x} s={[0.13, 0.14, 0.13]} p={[x, deckY(z) + 1.19, z]} material={lampMat()} shadow={false} />
          ))}
        </group>
      ))}
      {lamps.map(([x, z]) => (
        <group key={x + ',' + z} position={[x, sandY, z]}>
          <Box s={[0.16, 2.28, 0.16]} p={[0, 1.14, 0]} c={p.timber} />
          <Box s={[0.33, 0.48, 0.33]} p={[0, 2.52, 0]} material={lampMat()} />
          <Box s={[0.48, 0.11, 0.48]} p={[0, 2.81, 0]} c={p.timber} />
        </group>
      ))}
      {signs.map(({ x, z, width, name }) => (
        <group key={name} position={[x, sandY, z]} rotation-y={Math.PI}>
          <SignBoard spec={{ en: name, style: 'plate', fg: p.ivory, bg: p.turquoise }} w={width} h={1} p={[0, 1.35, 0]} frame={p.timber} />
          {[-1, 1].map((s) => (
            <Box key={s} s={[0.15, 1.88, 0.16]} p={[s * (width / 2 - 0.3), 0.94, -0.12]} c={p.timber} />
          ))}
        </group>
      ))}
      {[16, 80].map((z) => (
        <group key={z} position={[0, 6.65, z]}>
          <SignBoard
            spec={{ en: 'PALAWAN', style: 'plate', fg: p.ivory, bg: p.turquoise }}
            w={2.72}
            h={0.65}
            p={[0, 0, 0]}
            frame={null}
            depth={0.5}
          />
          <SignBoard
            spec={{ en: 'PALAWAN', style: 'plate', fg: p.ivory, bg: p.turquoise }}
            w={2.72}
            h={0.65}
            p={[0, 0, 0]}
            r={[0, Math.PI, 0]}
            frame={p.timber}
            depth={0.5}
          />
        </group>
      ))}
    </>
  )
}

function Horizon() {
  return (
    <>
      {[-135, -60, 44, 120].map((x, i) => (
        <group key={x} scale={0.74} position={[x, 0, 210 + (i % 3) * 27]} rotation-y={i * 0.34}>
          <Box s={[49, 5, 9]} p={[0, 1.2, 0]} c={p.hull} shadow={false} />
          <Box s={[49.1, 1, 9.1]} p={[0, 0.5, 0]} c={p.stripe} shadow={false} />
          <Box s={[7, 6, 7]} p={[-18, 6, 0]} c={p.ivory} shadow={false} />
          <Box s={[8, 1.1, 8]} p={[-18, 9, 0]} c={p.hull} shadow={false} />
          <Box s={[0.22, 4, 0.22]} p={[-18, 11, 0]} c={p.ivory} shadow={false} />
          {[-9, -1, 7, 15].map((cx, j) => (
            <Box key={cx} s={[7.9, 3 + (j % 2), 7.4]} p={[cx, 5, 0]} c={[p.turquoise, p.tile, p.trim][(i + j) % 3]} shadow={false} />
          ))}
        </group>
      ))}
      {Array.from({ length: 23 }, (_, i) => (
        <RainTree key={i} p={[-143 + i * 13, 0, -69 - (i % 3) * 7]} seed={i + 10} s={1.45 + 0.48 * Math.sin(i)} detail={1} shadow={false} />
      ))}
    </>
  )
}

export function SentosaWorld() {
  const land = useMemo(buildBeach, [])
  const wood = useMemo(buildStructures, [])
  useEffect(
    () => () => {
      land.dispose()
      wood.dispose()
    },
    [land, wood],
  )
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={0.02}>
        <planeGeometry args={[1300, 1300]} />
        <LagoonWater />
      </mesh>
      <mesh geometry={land} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} />
      </mesh>
      <mesh geometry={wood} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.87} />
      </mesh>
      <NightLights />
      <SignGlow />
      <group position-y={sandY}>
        <LampPools at={lamps} r={3.9} />
      </group>
      <StaticMerge>
        <LiteKit.Provider value>
          {trees.map(({ x, z }, i) => (
            <group key={i} position={[x, -0.24, z]} scale={1.04 + 0.24 * Math.sin(i * 4)} rotation-y={i * 2.4} rotation-z={0.14 * Math.cos(i)}>
              <StreetPalm />
            </group>
          ))}
          {groves.map(({ x, z }, i) => (
            <RainTree key={i} p={[x, sandY, z]} s={0.67 + 0.2 * Math.sin(i * 2.1)} seed={i + 160} detail={1} />
          ))}
          <BeachShop />
          <Furniture />
          <Horizon />
        </LiteKit.Provider>
      </StaticMerge>
      <Portal pose={portal} />
    </>
  )
}
