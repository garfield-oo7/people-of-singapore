'use client'

import { useEffect, useMemo, type ReactNode } from 'react'
import { BASE } from '../../layout'
import { roomGlassMat } from '../../materials'
import { Portal } from '../../world/Portal'
import { StaticMerge } from '../../world/StaticMerge'
import { RainTree } from '../../world/Trees'
import { Box, LiteKit } from '../../world/kit'
import { cap, dashes, Geo, pathEdges, ribbon } from '../build'
import { LampPools, NightLights, SignBoard, SignGlow, StoneTable, StreetLamp } from '../kit'
import type { Pt } from '../osm'
import { postHeight, streetSign, type DistrictLayout } from './layout'
import { roadPaint, type Batch } from './mesh'
import { p } from './palette'
import { ShopSigns } from './ShopSigns'

function pavement(layout: DistrictLayout) {
  const g = new Geo()
  cap(
    g.color(p.pavers),
    [
      [-520, -520],
      [520, -520],
      [520, 520],
      [-520, 520],
    ],
    -0.019,
  )
  if (layout.park) cap(g.color(p.grass), layout.park, -0.013)
  for (const road of layout.paths) {
    const { pts, width, foot } = road
    if (foot) {
      const edges = pathEdges(pts, width / 2)
      for (let i = 1; i < edges.length; i++) {
        const [a, b] = edges[i - 1], [c, d] = edges[i]
        cap(g.color(p.lane), [a, c, d, b], -0.008)
      }
      continue
    }
    ribbon(g.color(p.kerb), pts, width + 0.56, -0.004)
    ribbon(g.color(p.asphalt), pts, width, 0.001)
    if (width >= 7) {
      for (const segment of dashes(pts, 2.8, 4)) roadPaint(g.color(p.paint), layout, road, segment)
      for (const sign of [-1, 1]) for (const offset of [0.2, 0.38]) roadPaint(g.color(p.yellow), layout, road, pts, sign * (width / 2 - offset))
    }
  }
  for (const [x, z] of layout.crossings) {
    const width = layout.paths[0].width
    for (let dx = -width / 2 + 0.8; dx < width / 2 - 0.35; dx += 0.88)
      ribbon(
        g.color(p.paint),
        [
          [x + dx, z - 1.6],
          [x + dx, z + 1.6],
        ],
        0.45,
        0.013,
      )
  }
  for (const { x, z } of layout.trees) {
    const ring: Pt[] = Array.from({ length: 10 }, (_, i) => [x + Math.sin((i * Math.PI) / 5) * 0.72, z + Math.cos((i * Math.PI) / 5) * 0.72])
    cap(g.color(p.soil), ring, 0.006)
  }
  return g.build()
}

function Streets({ layout }: { layout: DistrictLayout }) {
  return (
    <>
      {layout.trees.map(({ x, z }, i) => (
        <RainTree key={i} p={[x, 0, z]} s={0.64 + 0.145 * Math.sin(2.9 * i)} seed={248 + i} detail={1} />
      ))}
      {layout.lamps.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]} rotation-y={Math.abs(x) < 14 ? (-Math.sign(x) * Math.PI) / 2 : Math.PI}>
          <StreetLamp />
        </group>
      ))}
      <ShopSigns shops={layout.shops} />
      {layout.signs.map(({ name, x, z, yaw, y = streetSign.y }) => (
        <group key={name} position={[x, 0, z]} rotation-y={yaw}>
          <Box s={[0.12, postHeight(y), 0.12]} p={[0, postHeight(y) / 2, 0]} c={p.iron} />
          {[0, Math.PI].map((angle) => (
            <SignBoard
              key={angle}
              spec={{ en: name, style: 'plate', bg: p.rail, fg: p.plaster }}
              w={streetSign.width}
              h={streetSign.height}
              p={[0, y, 0]}
              r={[0, angle, 0]}
              depth={0.14}
              frame={null}
            />
          ))}
        </group>
      ))}
      {layout.benches.map(({ x, z, w, yaw, h }, i) => (
        <group key={i} position={[x, 0, z]} rotation-y={yaw}>
          {[-0.18, 0, 0.18].map((d) => (
            <Box key={d} s={[w, 0.09, 0.155]} p={[0, h - 0.045, d]} c={p.wood} />
          ))}
          {[-1, 1].map((side) => (
            <Box key={side} s={[0.17, h - 0.08, 0.47]} p={[side * 0.37 * w, (h - 0.08) / 2, 0]} c={p.iron} />
          ))}
        </group>
      ))}
      {layout.tables?.map(([x, z], i) => (
        <StoneTable key={i} p={[x, 0, z]} />
      ))}
    </>
  )
}

export function HeritageWorld({ layout, build, children }: { layout: DistrictLayout; build: (batch: Batch) => void; children?: ReactNode }) {
  const geometry = useMemo(() => {
    const batch = { solid: new Geo(), windows: new Geo() }
    build(batch)
    return { street: pavement(layout), buildings: batch.solid.build(), windows: batch.windows.build(false) }
  }, [layout, build])
  useEffect(
    () => () => {
      for (const mesh of Object.values(geometry)) mesh.dispose()
    },
    [geometry],
  )
  return (
    <>
      <group position-y={BASE}>
        <mesh geometry={geometry.street} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.96} />
        </mesh>
        <mesh geometry={geometry.buildings} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.88} />
        </mesh>
        <mesh geometry={geometry.windows} material={roomGlassMat('warm')} />
        <LampPools at={layout.lamps} r={5} />
        <StaticMerge chunkSize={70}>
          <LiteKit.Provider value>
            <Streets layout={layout} />
            {children}
          </LiteKit.Provider>
        </StaticMerge>
      </group>
      <NightLights />
      <SignGlow />
      <Portal pose={layout.portal} />
    </>
  )
}
