'use client'

import { useEffect, useMemo, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace } from 'three'
import { C } from '@/lib/palette'
import { useMap } from '../../map/state'
import { player } from '../../people/bodies'
import { useGame } from '../../store'
import { rng } from '../../textures'
import { Portal } from '../../world/Portal'
import { StaticMerge } from '../../world/StaticMerge'
import { RainTree } from '../../world/Trees'
import { Box, LiteKit } from '../../world/kit'
import { cap, dashes, Geo, pathEdges, ribbon } from '../build'
import { LampPools, NightLights, SignBoard, SignGlow } from '../kit'
import type { Pt } from '../osm'
import { StreetPalm } from '../tanjongpagar/Street'
import { benches, CHUNK_COUNT, chunkAt, coveMarkers, eastEdge, landEdge, linkway, linkwayPosts, paths, portal, shopAprons, shopBuildings, shops, shore, spawn, trees } from './layout'
import { WaterMaterial } from '../../scene/Water'
import { addGroynes } from './groynes'
import { ECP } from './palette'
import { Playground } from './Playground'
import { playPads, tower } from './playgroundLayout'
import { BasketSwing, GreenRoofPavilion, Hut20C } from './RaintreeShelters'
import { basket, hut, pavilion } from './raintree'
import { siglapLamp } from './siglap'
import { SiglapFurniture } from './SiglapFurniture'

function strip(edge: readonly Pt[], extent: number): Pt[] {
  return [...edge, [edge[edge.length - 1][0], extent], [edge[0][0], extent]]
}

function pavedPath(geometry: Geo, path: readonly Pt[], width: number, y: number) {
  const edges = pathEdges(path, width / 2)
  cap(geometry, [...edges.map(([left]) => left), ...edges.map(([, right]) => right).reverse()], y)
}

function oval(geometry: Geo, x: number, z: number, rx: number, rz: number, y: number) {
  const ring: Pt[] = Array.from({ length: 48 }, (_, i) => {
    const angle = 2 * Math.PI * i / 48
    return [x + rx * Math.cos(angle), z + rz * Math.sin(angle)]
  })
  cap(geometry, ring, y)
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

const coast: Pt[] = [[-1000, shore[0][1]], ...shore, [1000, shore[shore.length - 1][1]]]
const siglapLightPool: Pt[] = [[siglapLamp.x, siglapLamp.z]]

const shallows = `col = mix(col, vec3(${new Color(ECP.shallows).toArray().join(',')}) * mix(1.,.14,night), .48 * smoothstep(.018,.025,point.y));`

function Coast() {
  const sea = useMemo(() => {
    const geometry = new Geo()
    // Blend the shallow fringe into open water across the first 1.8 metres.
    const edge = pathEdges(coast, 1.8)
    cap(geometry, strip(edge.map(pair => pair[1]), 1000), 0.018)
    for (let i = 1; i < edge.length; i++) {
      const a = coast[i - 1], b = coast[i], c = edge[i][1], d = edge[i - 1][1]
      geometry.quad([a[0], 0.025, a[1]], [b[0], 0.025, b[1]], [c[0], 0.018, c[1]], [d[0], 0.018, d[1]], [0, 1, 0])
    }
    return geometry.build(false)
  }, [])
  const ground = useMemo(() => {
    const geometry = new Geo()
    const grass: Pt[] = [[-1000, landEdge[0][1]], ...landEdge, [1000, landEdge[landEdge.length - 1][1]]]
    cap(geometry.color(ECP.grass), strip(grass, -340), 0.055)
    cap(geometry.color(ECP.sand), [...grass, ...coast.slice().reverse()], 0.055)
    for (const { x, z, rx, rz, color, y } of playPads) oval(geometry.color(color), x, z, rx, rz, y)
    for (const { kind, name, pts, width } of paths) {
      const cycle = kind === 'cycleway'
      const y = cycle ? 0.07 : name === 'Siglap Park Connector' ? 0.067 : 0.078
      pavedPath(geometry.color(cycle ? ECP.cycleway : ECP.footway), pts, width, y)
      if (cycle) {
        ribbon(geometry.color(ECP.cycleCentre), pts.filter(([x]) => x <= -276), 0.11, 0.076)
        for (const dash of dashes(pts, 0.85, 1.05)) {
          for (const side of [-1, 1]) ribbon(geometry.color(ECP.cycleEdge), dash, 0.16, 0.076, side * (width / 2 - 0.13))
        }
      }
    }
    addGroynes(geometry)
    const mesh = geometry.build()
    const { position, uv } = mesh.attributes
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 7, position.getZ(i) / 7)
    return mesh
  }, [])
  const grain = useMemo(terrainGrain, [])
  useEffect(() => () => { ground.dispose(); sea.dispose(); grain.dispose() }, [grain, ground, sea])
  return <>
    <mesh name="East Coast Park sea" geometry={sea}><WaterMaterial tint={ECP.water} landmarks={shallows} /></mesh>
    <mesh name="East Coast Park shoreline and paths" geometry={ground} receiveShadow>
      <meshStandardMaterial vertexColors map={grain} roughness={0.94} />
    </mesh>
  </>
}

// Low-poly landmarks span multiple detail cells. Keep the shells, roofs and supports together.
function CoastBuildings() {
  return <StaticMerge>
    <LiteKit.Provider value>
      {shopAprons.map(({ x, z, w, d }) =>
        <Box key={x} s={[w, 0.04, d]} p={[x, 0.05, z]} c={ECP.footway} />)}
      {shopBuildings.map(({ x, z, w, d }) => (
        <group key={x} position={[x, 0.06, z]}>
          <Box s={[w, 3.6, d]} p={[0, 1.8, 0]} c={C.GLASS} />
          <Box s={[w + 1.2, 0.24, d + 1.2]} p={[0, 3.72, 0]} c={C.STEEL} />
        </group>
      ))}
      <group position={[linkway.x, 0.06, linkway.z]} rotation-y={linkway.yaw}>
        <Box s={[linkway.length, 0.17, linkway.width]} p={[0, 3.22, 0]} c={C.STEEL} />
        <Box s={[linkway.length, 0.03, linkway.width]} p={[0, 0.015, 0]} c={ECP.footway} />
      </group>
      {linkwayPosts.map(({ x, z }) =>
        <group key={x} position={[x, 0.06, z]}>
          <Box s={[0.19, 3.2, 0.19]} p={[0, 1.6, 0]} c={C.STEEL} />
          <Box s={[0.36, 0.3, 0.36]} p={[0, 0.15, 0]} c={C.WALL_WHITE} />
        </group>)}
    </LiteKit.Provider>
  </StaticMerge>
}

function CoastDetails({ cell }: { cell: number }) {
  return <group name={`East Coast Park detail ${cell}`}>
    <StaticMerge>
      <LiteKit.Provider value>
        {chunkAt(tower.x) === cell && <Playground />}
        {chunkAt(basket.x) === cell && <BasketSwing />}
        {chunkAt(hut[0]) === cell && <Hut20C />}
        {chunkAt(pavilion[0][0]) === cell && <GreenRoofPavilion />}
        {chunkAt(siglapLamp.x) === cell && <SiglapFurniture />}
        {trees.filter(({ x }) => chunkAt(x) === cell).map(({ x, z, palm }) => palm ? (
          <group key={x} position={[x, 0.06, z]} scale={0.72}><StreetPalm /></group>
        ) : <RainTree key={x} p={[x, 0.06, z]} s={0.78} seed={Math.round(x + 400)} detail={1} />)}
        {benches.filter(({ x }) => chunkAt(x) === cell).map(({ x, z, w, h }) => (
          <group key={x} position={[x, 0.06, z]}>
            <Box s={[w, 0.09, 0.58]} p={[0, h - 0.045, 0]} c={C.WOOD} />
            <Box s={[1.95, 0.31, 0.07]} p={[0, 0.76, -0.25]} c={C.WOOD} />
            {[-0.68, 0.68].map(leg => <Box key={leg} s={[0.075, 0.8, 0.46]} p={[leg, 0.4, -0.03]} c={C.STEEL} />)}
          </group>
        ))}
        {shops.filter(({ x }) => chunkAt(x) === cell).map(({ key, name, arrivalLookAt, color, yaw }) => (
          <group key={key} position={[arrivalLookAt.x, 0.06, arrivalLookAt.z]} rotation-y={yaw}>
            {[-6, -3.6, -1.25, 0, 1.25, 3.6, 6].map(x =>
              <Box key={x} s={[0.12, 3.6, 0.13]} p={[x, 1.8, 0.04]} c={C.STEEL} />)}
            <Box s={[2.6, 0.12, 0.13]} p={[0, 2.4, 0.04]} c={C.STEEL} />
            <Box s={[12.4, 1, 0.15]} p={[0, 3.02, 0.12]} c={color} />
            <SignBoard spec={{ en: name, bg: color, fg: C.WALL_WHITE, style: 'fascia' }}
              w={Math.min(10, 1 + name.length * 0.41)} h={0.88} p={[0, 3.02, 0.22]} frame={null} />
          </group>
        ))}
        {coveMarkers.filter(({ x }) => chunkAt(x) === cell).map(({ key, name, x, z }) => (
          <group key={key} position={[x, 0.06, z - 2]}>
            <Box s={[4.04, 0.20, 0.64]} p={[0, 0.10, 0]} c={ECP.cycleway} />
            <SignBoard spec={{ en: name.toUpperCase(), bg: ECP.monument, fg: C.WALL_WHITE, style: 'plate' }}
              w={3.88} h={0.85} p={[0, 0.64, 0]} depth={0.6} frame={ECP.monument} />
          </group>
        ))}
      </LiteKit.Provider>
    </StaticMerge>
  </group>
}

const detailCells = Array.from({ length: CHUNK_COUNT }, (_, i) => i)

function EastEdgeCue() {
  const [anchorZ, setAnchorZ] = useState<number | null>(null)
  const playing = useGame(s => s.phase === 'play' && !s.paused)
  const mapOpen = useMap(s => s.open)
  useFrame(() => {
    const p = player.pos
    if (!p) return
    const cycleDistance = Math.abs(p.z - eastEdge.cyclewayZ)
    const promenadeDistance = Math.abs(p.z - eastEdge.promenadeZ)
    const z = cycleDistance < promenadeDistance ? eastEdge.cyclewayZ : eastEdge.promenadeZ
    const next = Math.hypot(p.x - eastEdge.x, p.z - z) < 14 ? z : null
    if (next !== anchorZ) setAnchorZ(next)
  })
  if (anchorZ === null || !playing || mapOpen) return null
  return <Html position={[eastEdge.x, 1.1, anchorZ]} center zIndexRange={[20, 0]} wrapperClass="np-wrap">
    <span className="np np-role">Walkable area ends here</span>
  </Html>
}

export function EastCoastParkWorld() {
  const [cell, setCell] = useState(() => chunkAt(spawn.x))
  useFrame(() => {
    const next = chunkAt(player.pos?.x ?? spawn.x)
    if (next !== cell) setCell(next)
  })
  return <>
    <Coast />
    <CoastBuildings />
    <SignGlow />
    <NightLights />
    {Math.abs(chunkAt(siglapLamp.x) - cell) <= 1 && <group position-y={0.058}>
      <LampPools at={siglapLightPool} r={5.2} />
    </group>}
    {cell === CHUNK_COUNT - 1 && <EastEdgeCue />}
    {detailCells.filter(other => Math.abs(other - cell) <= 1).map(other => <CoastDetails key={other} cell={other} />)}
    <Portal pose={portal} />
  </>
}
