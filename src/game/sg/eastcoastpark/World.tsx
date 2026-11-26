'use client'

import { useEffect, useMemo, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { C } from '@/lib/palette'
import { player } from '../../people/bodies'
import { rng } from '../../textures'
import { Portal } from '../../world/Portal'
import { StaticMerge } from '../../world/StaticMerge'
import { RainTree } from '../../world/Trees'
import { Box, LiteKit } from '../../world/kit'
import { cap, dashes, Geo, pathEdges, ribbon } from '../build'
import { SignBoard, SignGlow } from '../kit'
import type { Pt } from '../osm'
import { StreetPalm } from '../tanjongpagar/Street'
import { benches, CHUNK_COUNT, chunkAt, destinations, landEdge, paths, portal, shore, spawn, trees } from './layout'
import { ECP } from './palette'

function strip(edge: readonly Pt[], extent: number): Pt[] {
  return [...edge, [edge[edge.length - 1][0], extent], [edge[0][0], extent]]
}

function pavedPath(geometry: Geo, path: readonly Pt[], width: number, y: number) {
  const edges = pathEdges(path, width / 2)
  cap(geometry, [...edges.map(([left]) => left), ...edges.map(([, right]) => right).reverse()], y)
}

function terrainGrain() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(128, 128)
  const random = rng(570)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const shade = 222 + random() * 33
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade
    pixels.data[i + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  return texture
}

function Coast() {
  const ground = useMemo(() => {
    const geometry = new Geo()
    const grass: Pt[] = [[-1000, landEdge[0][1]], ...landEdge, [1000, landEdge[landEdge.length - 1][1]]]
    const coast: Pt[] = [[-1000, shore[0][1]], ...shore, [1000, shore[shore.length - 1][1]]]
    cap(geometry.color(ECP.grass), strip(grass, -340), 0.055)
    cap(geometry.color(ECP.sand), [...grass, ...coast.slice().reverse()], 0.055)
    cap(geometry.color(ECP.water), strip(coast, 1000), 0.018)
    ribbon(geometry.color(ECP.shallows), coast, 1.8, 0.025, 1.05)
    for (const { kind, pts, width } of paths) {
      const cycle = kind === 'cycleway'
      pavedPath(geometry.color(cycle ? ECP.cycleway : ECP.footway), pts, width, cycle ? 0.07 : 0.078)
      if (cycle) for (const dash of dashes(pts, 2, 5)) pavedPath(geometry.color(C.WALL_WHITE), dash, 0.095, 0.076)
    }
    const mesh = geometry.build()
    const { position, uv } = mesh.attributes
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 7, position.getZ(i) / 7)
    return mesh
  }, [])
  const grain = useMemo(terrainGrain, [])
  useEffect(() => () => { ground.dispose(); grain.dispose() }, [grain, ground])
  return <mesh name="East Coast Park shoreline and paths" geometry={ground} receiveShadow>
    <meshStandardMaterial vertexColors map={grain} roughness={0.94} />
  </mesh>
}

function CoastDetails({ cell }: { cell: number }) {
  return <group name={`East Coast Park detail ${cell}`}>
    <StaticMerge>
      <LiteKit.Provider value>
        {trees.filter(({ x }) => chunkAt(x) === cell).map(({ x, z, palm }) => palm ? (
          <group key={x} position={[x, 0.06, z]} scale={0.72}><StreetPalm /></group>
        ) : <RainTree key={x} p={[x, 0.06, z]} s={0.78} seed={Math.round(x + 400)} detail={1} />)}
        {benches.filter(({ x }) => chunkAt(x) === cell).map(({ x, z }) => (
          <group key={x} position={[x, 0.06, z]}>
            <Box s={[1.95, 0.09, 0.58]} p={[0, 0.49, 0]} c={C.WOOD} />
            <Box s={[1.95, 0.31, 0.07]} p={[0, 0.76, -0.25]} c={C.WOOD} />
            {[-0.68, 0.68].map(leg => <Box key={leg} s={[0.075, 0.8, 0.46]} p={[leg, 0.4, -0.03]} c={C.STEEL} />)}
          </group>
        ))}
        {destinations.filter(({ x }) => chunkAt(x) === cell).map(({ key, name, x, z }) => (
          <group key={key} position={[x + 3.4, 0.06, z - 2.7]} rotation-y={-0.75}>
            <Box s={[0.09, 2.65, 0.09]} p={[0, 1.325, 0]} c={C.STEEL} />
            <SignBoard spec={{ en: name, bg: ECP.sign, fg: C.WALL_WHITE, style: 'plate' }}
              w={2.5} h={0.78} p={[0, 2.65, 0]} frame={C.STEEL} />
          </group>
        ))}
      </LiteKit.Provider>
    </StaticMerge>
  </group>
}

const detailCells = Array.from({ length: CHUNK_COUNT }, (_, i) => i)

export function EastCoastParkWorld() {
  const [cell, setCell] = useState(() => chunkAt(spawn.x))
  useFrame(() => {
    const next = chunkAt(player.pos?.x ?? spawn.x)
    if (next !== cell) setCell(next)
  })
  return <>
    <Coast />
    <SignGlow />
    {detailCells.filter(other => Math.abs(other - cell) <= 1).map(other => <CoastDetails key={other} cell={other} />)}
    <Portal pose={portal} />
  </>
}
