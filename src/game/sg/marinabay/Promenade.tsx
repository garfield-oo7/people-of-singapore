'use client'

import { MB } from './palette'
import { fullertonBank } from './mappedAreas'
import * as T from 'three'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { C } from '@/lib/palette'
import { lampMat, lights } from '../../materials'
import { Box, Cyl } from '../../world/kit'
import { RainTree } from '../../world/Trees'
import { StaticMerge } from '../../world/StaticMerge'
import { NightLights, SignBoard, SignGlow } from '../kit'
import { contours, islands, sample, type FieldWindow } from '../field'
import { shoreField } from './shore'
import { cap, Geo, pathEdges, walls } from '../build'
import { benches, FOUNTAIN, kiosk, nearHalf, driveWalks, approachHeight, jubilee, jubileeHeight, jubileeHalfWidth, NEAR_SHORE_REACH, nearShore, STEP_RADIUS, stepSeats, plazaHeight, stepZone, STEP_H, STEP_N, STEP_W, parkLamps, parkSign, planterRim, railSegments, trees, WATER, waterY } from './layout'
import { Sculpture, type V } from './sculpt'
import type { Pt } from '../osm'

function paving() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = MB.joint
  g.fillRect(0, 0, 512, 512)
  const slabs = [MB.slabA, MB.slabB, MB.slabC, MB.slabD, MB.slabE]
  for (let row = 0; row < 8; row++)
    for (let j = -1; j < 5; j++) {
      const x = j * 128 + 64 * (row % 2),
        y = row * 64
      g.fillStyle = slabs[(row * 7 + j + 6) % 5]
      g.fillRect(x + 1, y + 1, 126, 62)
      g.fillStyle = MB.slabEdge
      g.fillRect(x + 2, y + 2, 124, 1)
    }
  const t = new T.CanvasTexture(c)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function bridgeLightFalloff() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(32, 32, 3, 32, 32, 31)
  gradient.addColorStop(0, 'rgba(255,255,255,0.85)')
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.32)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(canvas)
}

// Distances start 15 m along the original quay, where the corrected straight rail begins.
function fullertonWalk(a: Pt, b: Pt, pave: Geo, rails: Sculpture) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
  const at = (along: number, waterward: number, height: number): V => [
    a[0] + dx * along + dz * waterward, height, a[1] + dz * along - dx * waterward,
  ]
  const strip = (start: number, end: number, tint: string) => {
    const points = [at(start, -0.8, 0.014), at(end, -0.8, 0.014), at(end, -4.5, 0.014), at(start, -4.5, 0.014)] as const
    const uv: [number, number][] = [[0, start / 4], [0, end / 4], [3.7 / 4, end / 4], [3.7 / 4, start / 4]]
    pave.color(tint).quad(...points, [0, 1, 0], uv)
  }
  for (let along = 61; along < 141; along += 8) {
    strip(along, along + 1, MB.quayCharcoal)
    strip(along + 1, along + 1.35, MB.quayRedStone)
    strip(along + 1.35, along + 8, MB.quaySlab)
  }

  // Troughs hang outside the rail. Small gaps separate the troughs.
  const trough = new T.BoxGeometry(1, 1, 1)
  const spray = new T.IcosahedronGeometry(1)
  const yaw = Math.atan2(dx, dz)
  for (let bay = 0; bay < 17; bay++) {
    const start = 101 + bay * 2.5
    rails.add(trough, MB.quayTrough, at(start + 1.2, 0.29, 0.44), [0.38, 0.32, 2.36], [0, yaw, 0])
    for (let clump = 0; clump < 7; clump++) {
      const n = bay * 7 + clump
      const along = start + 0.18 + clump * 0.33
      const height = 0.73 + 0.075 * Math.sin(n * 2.8) + 0.08 * Math.sin(bay)
      const offset = 0.3 + 0.055 * Math.cos(n * 1.7)
      rails.add(spray, n % 3 ? MB.bougainvilleaLeaf : MB.bougainvilleaLeafLight, at(along, offset, height), [0.25, 0.23, 0.33], [0, yaw + n, 0])
      for (let bud = 0; bud < 4; bud++) {
        const phase = n + bud * 1.57
        rails.add(spray, bud % 3 ? MB.bougainvilleaBract : MB.bougainvilleaBractLight,
          at(along + 0.17 * Math.sin(phase), offset + 0.16 * Math.cos(phase), height + 0.12 + 0.06 * Math.cos(phase)),
          [0.065, 0.075, 0.085], [0, phase, 0])
      }
    }
  }
  trough.dispose()
  spray.dispose()
}

function fountainWindow(radius: number): FieldWindow {
  const { x0, z0, cell, rows, cols } = nearShore
  const [x, z] = FOUNTAIN
  // Marching squares also samples the neighbouring node of each crossing cell.
  return {
    firstCol: Math.max(0, Math.floor((x - radius - x0) / cell) - 1),
    lastCol: Math.min(cols - 1, Math.ceil((x + radius - x0) / cell) + 1),
    firstRow: Math.max(0, Math.floor((z - radius - z0) / cell) - 1),
    lastRow: Math.min(rows - 1, Math.ceil((z + radius - z0) / cell) + 1),
  }
}

export function groundGeometry() {
  const pave = new Geo(),
    base = new Geo(),
    edge = new Geo(),
    inlay = new Geo(),
    bridgePools = new Geo()
  base.color(MB.land)
  const farShore = shoreField(WATER, 1500, 5, { hole: nearHalf - 6, reach: 15 })
  for (const land of islands(contours(farShore, 1.5))) cap(base, land.outer, -0.12, true, undefined, land.holes)
  const field = { ...nearShore, d: nearShore.d.slice() }
  const derive = (window: FieldWindow, fn: (distance: number, zone: number) => number) => {
    for (let row = window.firstRow; row <= window.lastRow; row++) {
      const z = nearShore.z0 + row * nearShore.cell
      for (let col = window.firstCol; col <= window.lastCol; col++) {
        const x = nearShore.x0 + col * nearShore.cell
        const index = row * nearShore.cols + col
        field.d[index] = fn(nearShore.d[index], stepZone(x, z))
      }
    }
  }
  const top = STEP_N * STEP_W
  // Beyond this window, -zone is at least the greatest possible shore distance.
  derive(fountainWindow(STEP_RADIUS + NEAR_SHORE_REACH), (d, z) => Math.min(d, Math.max(d - top, -z)))
  const near = contours(field, 0.08)
  for (const isl of islands(near)) cap(pave, isl.outer, 0, true, (p) => [p[0] / 1.6, p[1] / 1.6], isl.holes)
  const steps = edge
  const window = fountainWindow(STEP_RADIUS)
  for (let k = 0; k < STEP_N; k++) {
    const y = 0 - (STEP_N - k) * STEP_H
    derive(window, (d, z) => Math.min(d - k * STEP_W, z))
    const loops = contours(field, 0.08, window)
    steps.color(k % 2 ? MB.treadLight : MB.treadDark)
    for (const isl of islands(loops)) cap(steps, isl.outer, y, true, undefined, isl.holes)
    steps.color(MB.riser)
    for (const l of loops) walls(steps, l, k === 0 ? waterY - 0.8 : y - STEP_H, () => y)
  }
  for (const loop of near) walls(edge, loop, waterY - 0.22, () => -0.006)
  // Leave the north edge of the viewing pier and both sides of the promenade readable
  // from the water: warm coping stone above a darker tide mark.
  const rails = new Sculpture()
  const bridgeLenses = new Sculpture()
  const lightHousing = new T.BoxGeometry(0.16, 0.24, 0.19)
  const lightLens = new T.BoxGeometry(0.025, 0.09, 0.15)
  const bridgeUpright = new T.BoxGeometry(0.20, 1.18, 0.035)
  bridgeUpright.translate(0, 0.59, 0)
  bridgeUpright.applyMatrix4(new T.Matrix4().makeShear(0, 0, 0.075, 0, 0, 0))
  const bridgeCable = new T.CylinderGeometry(0.012, 0.012, 1, 3, 1, true)
  const bridgePosts = { 1: 0, '-1': 0 }
  function balustrade(a: Pt, b: Pt, start = 0, end = start, lightSide?: 1 | -1, skipFirstPost = false) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz)
    const count = Math.ceil(len / 2.55)
    for (let i = skipFirstPost ? 1 : 0; i < count; i++) {
      const h = start + (end - start) * i / count
      const x = a[0] + (dx * i) / count,
        z = a[1] + (dz * i) / count
      if (lightSide) {
        const yaw = Math.atan2(lightSide * dx, lightSide * dz)
        rails.add(bridgeUpright, MB.handrail, [x, h, z], undefined, [0, yaw, 0])
      } else {
        rails.rod([x, h, z], [x, h + 1.06, z], 0.086, MB.post, 0.073)
        rails.rod([x, h + 0.02, z], [x, h + 0.095, z], 0.14, MB.postBase)
      }
      const post = lightSide === undefined ? 0 : bridgePosts[lightSide]++
      // The first post sits on the landing seam, where the deck and quay heights diverge.
      if (lightSide && post > 0 && post % 2 === 0) {
        const nx = lightSide * dz / len, nz = -lightSide * dx / len
        const rotation: [number, number, number] = [0, -Math.atan2(nz, nx), 0]
        rails.add(lightHousing, MB.lampHousing, [x - nx * 0.12, h + 0.25, z - nz * 0.12], undefined, rotation)
        bridgeLenses.add(lightLens, MB.bridgeLamp, [x - nx * 0.207, h + 0.22, z - nz * 0.207], undefined, rotation)
        const floor = (inward: number, along: number): [number, number, number] => {
          const px = x - nx * inward + dx / len * along
          const pz = z - nz * inward + dz / len * along
          return [px, jubileeHeight(pz) + 0.016, pz]
        }
        bridgePools.quad(floor(0.06, -0.62), floor(1.3, -0.62), floor(1.3, 0.62), floor(0.06, 0.62), [0, 1, 0])
      }
    }
    if (lightSide) {
      const midX = (a[0] + b[0]) / 2, midZ = (a[1] + b[1]) / 2
      const rise = end - start
      const rotation: [number, number, number] = [0, -Math.atan2(dz, dx), Math.atan2(rise, len) - Math.PI / 2]
      const length = Math.hypot(len, rise)
      for (let strand = 1; strand <= 10; strand++) {
        if (strand === 8) continue // Handrail at this height, below the top two cables.
        rails.add(bridgeCable, MB.crossrail, [midX, (start + end) / 2 + strand * 0.112, midZ], [1, length, 1], rotation)
      }
      rails.rod([a[0], start + 0.896, a[1]], [b[0], end + 0.896, b[1]], 0.033, MB.handrail)
      return
    }
    for (const [y, r, color] of [
      [1.08, 0.075, MB.handrail],
      [0.72, 0.033, MB.crossrail],
      [0.39, 0.033, MB.crossrail],
    ] as const)
      rails.rod([a[0], start + y, a[1]], [b[0], end + y, b[1]], r, color)
  }
  function paveStripe(path: Pt[], width: number, y: number, offset = 0) {
    const inner = pathEdges(path, offset - width / 2)
    const outer = pathEdges(path, offset + width / 2)
    const point = ([x, z]: Pt): [number, number, number] => [x, y, z]
    for (let i = 1; i < path.length; i++) {
      inlay.quad(point(inner[i-1][0]), point(inner[i][0]), point(outer[i][0]), point(outer[i-1][0]), [0,1,0])
    }
  }
  const railRuns: Pt[][] = []
  function upperQuay(a: Pt, b: Pt) {
    const last = railRuns.at(-1)
    const end = last?.at(-1)
    if (end && end[0] === a[0] && end[1] === a[1]) last?.push(b)
    else railRuns.push([a, b])
  }
  // The waterfront drops a full flight at the circular ends of the steps.
  // A sloping handrail between map nodes leaves the middle posts in midair.
  const tread = -STEP_N * STEP_H
  for (const [a, b] of railSegments) {
    const lowA = stepZone(...a) > 0, lowB = stepZone(...b) > 0
    if (!lowA && !lowB) {
      balustrade(a, b, plazaHeight(...a), plazaHeight(...b))
      upperQuay(a, b)
      if (a === fullertonBank[0] && b === fullertonBank[1]) fullertonWalk(a, b, pave, rails)
      continue
    }
    let start = a, end = b
    if (lowA !== lowB) {
      const high = lowA ? b : a, low = lowA ? a : b
      const dx = low[0] - high[0], dz = low[1] - high[1]
      const at = (t: number): Pt => [high[0] + dx * t, high[1] + dz * t]
      let lo = 0, hi = 1
      for (let j = 0; j < 16; j++) {
        const t = (lo + hi) / 2
        if (stepZone(...at(t)) > 0) hi = t
        else lo = t
      }
      const seam = at(lo)
      const trim = at(lo - 1 / Math.hypot(dx, dz))
      if (lowA) {
        upperQuay(trim, high)
        balustrade(seam, high, 0, 0, undefined, true)
        end = seam
      } else {
        upperQuay(high, trim)
        balustrade(high, seam)
        start = seam
      }
      rails.rod([seam[0], tread, seam[1]], [seam[0], 1.08, seam[1]], 0.09, MB.post)
    }
    balustrade(start, end, tread, tread, undefined, !lowA)
    // A narrow coping supports the post feet along the rasterised waterline.
    const [[p, q], [r, s]] = pathEdges([start, end], 0.18)
    const rim = [p, r, s, q]
    cap(edge.color(MB.treadDark), rim, tread + 0.012)
    walls(edge.color(MB.riser), rim, waterY - 0.2, () => tread + 0.012)
  }
  for (const path of railRuns) {
    inlay.color(MB.inlay)
    paveStripe(path, 0.46, 0.012, -0.2)
    inlay.color(MB.inlayDark)
    paveStripe(path, 0.16, 0.015, -0.72)
  }
  function deck(path: Pt[], half: number, height: (z: number) => number, depth: number, isJubilee = false) {
    const edges = pathEdges(path, half)
    for (let i = 1; i < path.length; i++) {
      const [a, d] = edges[i - 1], [b, c] = edges[i]
      const ya = height(isJubilee ? a[1] : path[i - 1][1]), yb = height(isJubilee ? b[1] : path[i][1])
      const yc = isJubilee ? height(c[1]) : yb, yd = isJubilee ? height(d[1]) : ya
      const vertex = ([x, z]: Pt, y: number): [number, number, number] => [x, y, z]
      edge.color(MB.bridgePaving).quad(vertex(a, ya), vertex(b, yb), vertex(c, yc), vertex(d, yd), [0, 1, 0])
      edge.color(MB.bridge).quad(vertex(a, ya-depth), vertex(b, yb-depth), vertex(c, yc-depth), vertex(d, yd-depth), [0,-1,0])
      for (const [from, to, side, start, end] of [[a, b, 1, ya, yb], [d, c, -1, yd, yc]] as const) {
        const normal: [number, number, number] = [side * (to[1] - from[1]), 0, side * (from[0] - to[0])]
        edge.color(MB.trim).quad(vertex(from, start), vertex(to, end), vertex(to, end-depth), vertex(from, start-depth), normal)
        balustrade(from, to, start, end, isJubilee ? side : undefined)
      }
    }
  }
  deck(jubilee, jubileeHalfWidth, jubileeHeight, 0.48, true)
  bridgeUpright.dispose()
  bridgeCable.dispose()
  lightHousing.dispose()
  lightLens.dispose()
  for (const path of driveWalks) deck(path, 2.15, (z) => approachHeight(z) + 0.025, 0.16)
  for (const [x, z] of [[-13.49, -86.78], [3.98, -179.58]]) {
    rails.rod([x, waterY - 0.5, z], [x, jubileeHeight(z) - 0.48, z], 0.8, MB.bridge, 0.65)
  }
  const drum: Pt[] = Array.from({ length: 72 }, (_, i) => {
    const theta = i * Math.PI / 36
    return [FOUNTAIN[0] + 5 * Math.cos(theta), FOUNTAIN[1] + 5 * Math.sin(theta)]
  })
  edge.color(MB.plinthRiser)
  walls(edge, drum, waterY - 0.2, () => 0.48)
  edge.color(MB.plinthEdge)
  cap(edge, drum, 0.48, true)
  // Crescent of low clipped planting embedded in the landward rim.
  const hedge: Pt[] = Array.from({ length: 29 }, (_, i) => {
    const theta = Math.PI * (0.67 + i / 42)
    return [FOUNTAIN[0] + 4.3 * Math.cos(theta), FOUNTAIN[1] + 4.3 * Math.sin(theta)]
  })
  for (let i = 1; i < hedge.length; i++) {
    const [x,z] = hedge[i-1], [xx,zz] = hedge[i]
    rails.rod([x,0.65,z], [xx,0.65,zz], 0.3, MB.planter)
  }
  for (const r of [5.2, 5.39, 8.8]) {
    const arc: Pt[] = Array.from({ length: 50 }, (_, i) => {
      const t = Math.PI * (0.34 + (1.3 * i) / 49)
      return [FOUNTAIN[0] + r * Math.cos(t), FOUNTAIN[1] + r * Math.sin(t)]
    })
    inlay.color(r === 5.39 ? MB.arcLight : MB.arcDark)
    const width = r === 5.2 ? 0.16 : 0.08
    paveStripe(arc.filter(([x, z]) => sample(nearShore, x, z) > top + width), width, 0.008)
  }
  return {
    base: base.build(), pave: pave.build(), edge: edge.build(), inlay: inlay.build(),
    rails: rails.finish(), bridgeLenses: bridgeLenses.finish(), bridgePools: bridgePools.build(false),
  }
}

function Kiosk() {
  return (
    <group position={[kiosk.x, 0, kiosk.z]} rotation={[0, kiosk.yaw, 0]}>
      <Box s={[kiosk.width, kiosk.height, kiosk.length]} p={[0, kiosk.height / 2, 0]} c={MB.kiosk} />
      <Box s={[3.95, 0.27, 8.65]} p={[0, 0.16, 0]} c={C.CONCRETE_AGED} />
      <Box s={[4.2, 0.45, 8.85]} p={[0, 2.83, 0]} c={C.WALL_BUTTER} />
      <Box s={[4.45, 0.18, 9.05]} p={[0, 3.13, 0]} c={MB.kioskCap} />
      <Box s={[0.11, 1.41, 5.7]} p={[-1.9, 1.76, 0]} c={MB.kioskGlass} />
      <Box s={[0.83, 0.15, 6.08]} p={[-2.17, 1.11, 0]} c={C.WOOD} />
      {[-2.94, 0, 2.94].map((z) => (
        <Box key={z} s={[0.17, 1.6, 0.14]} p={[-1.98, 1.75, z]} c={C.CONCRETE_WARM} />
      ))}
      {Array.from({ length: 15 }, (_, i) => (
        <Box
          key={i}
          s={[1.18, 0.085, 0.46]}
          p={[-2.33, 2.57, -3.22 + i * 0.46]}
          r={[0, 0, 0.16]}
          c={i % 2 ? MB.canopy : C.WALL_BUTTER}
        />
      ))}
      {[-1.8, -1.25, 1.7].map((z, i) => (
        <Cyl key={z} rt={0.185} h={0.47} p={[-2.14, 1.42, z]} c={[C.TERRACOTTA, C.WALL_BUTTER, C.WALL_MINT][i]} />
      ))}
    </group>
  )
}
function Bench({ p }: { p: Pt }) {
  return (
    <group position={[p[0], 0, p[1]]}>
      {[-0.92, 0.92].map((z) => (
        <Box key={z} s={[0.75, 0.45, 0.27]} p={[0, 0.22, z]} c={C.CONCRETE_AGED} />
      ))}
      {[-0.25, 0, 0.25].map((x) => (
        <Box key={x} s={[0.23, 0.11, 2.85]} p={[x, 0.49, 0]} c={MB.timber} />
      ))}
      <Box s={[0.11, 0.29, 2.85]} p={[-0.38, 0.85, 0]} r={[0, 0, 0.14]} c={MB.timber} />
      {[-1.05, 1.05].map((z) => (
        <Box key={z} s={[0.1, 0.6, 0.1]} p={[-0.33, 0.58, z]} c={MB.benchFrame} />
      ))}
    </group>
  )
}

export function Promenade() {
  const g = useMemo(groundGeometry, [])
  const tex = useMemo(paving, [])
  const bridgeLamps = useRef<T.MeshStandardMaterial>(null)
  const bridgePools = useRef<T.MeshBasicMaterial>(null)
  const falloff = useMemo(bridgeLightFalloff, [])
  useEffect(() => () => {
    falloff.dispose()
    for (const geometry of Object.values(g)) geometry.dispose()
    tex.dispose()
  }, [falloff, g, tex])
  useFrame(() => {
    if (bridgeLamps.current) bridgeLamps.current.emissiveIntensity = lights.value * 4
    if (bridgePools.current) bridgePools.current.opacity = lights.value * 0.55
  })
  return (
    <>
      <mesh geometry={g.base} receiveShadow>
        <meshStandardMaterial vertexColors />
      </mesh>
      <mesh geometry={g.pave} receiveShadow>
        <meshStandardMaterial map={tex} vertexColors roughness={0.87} />
      </mesh>
      <mesh geometry={g.edge} receiveShadow>
        <meshStandardMaterial vertexColors />
      </mesh>
      <mesh geometry={g.inlay} receiveShadow>
        <meshStandardMaterial vertexColors />
      </mesh>
      <mesh geometry={g.rails} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.39} metalness={0.48} />
      </mesh>
      <mesh name="Jubilee bridge rail lights" geometry={g.bridgeLenses}>
        <meshStandardMaterial ref={bridgeLamps} vertexColors emissive={MB.bridgeLamp} emissiveIntensity={0} />
      </mesh>
      <mesh name="Jubilee bridge light pools" geometry={g.bridgePools}>
        <meshBasicMaterial ref={bridgePools} color={MB.bridgeLamp} transparent opacity={0} map={falloff} depthWrite={false} />
      </mesh>
      <StaticMerge>
        {stepSeats.map(seat => <Box key={seat.z} s={[0.58, seat.h, seat.w]} p={[seat.x, plazaHeight(seat.x, seat.z) + seat.h / 2, seat.z]} c={MB.treadLight} />)}
        <Kiosk />
        {benches.map((p, i) => (
          <Bench key={i} p={p} />
        ))}
        {trees.map(([x, z], i) => (
          <group key={i}>
            <Cyl rt={planterRim.radius} rb={1.71} h={planterRim.height} seg={planterRim.segments} p={[x, 0.22, z]} c={C.CONCRETE_WARM} />
            <Cyl rt={1.62} h={0.085} p={[x, 0.44, z]} c={MB.planter} />
            <RainTree p={[x, 0.4, z]} seed={361 + i} detail={3} s={0.92 + (i % 2) * 0.17} />
          </group>
        ))}
        {parkLamps.map(([x, z]) => (
          <group key={x} position={[x, 0, z]}>
            <Cyl rt={0.14} rb={0.22} h={0.5} p={[0, 0.25, 0]} c={MB.lampBase} />
            <Cyl rt={0.074} rb={0.12} h={3.65} p={[0, 2.1, 0]} c={MB.lampShaft} />
            <Cyl rt={0.36} rb={0.18} h={0.22} p={[0, 3.97, 0]} c={MB.lampHousing} />
            <mesh material={lampMat()} position={[0, 4.22, 0]}>
              <cylinderGeometry args={[0.4, 0.31, 0.42, 12]} />
            </mesh>
            <Cyl rt={0.19} rb={0.48} h={0.17} p={[0, 4.52, 0]} c={MB.lampCap} />
          </group>
        ))}
        <group position={[parkSign[0], 0, parkSign[1]]} rotation={[0, -1.77, 0]} scale={0.86}>
          <Box s={[3.66, 0.29, 0.65]} p={[0, 0.145, 0]} c={C.CONCRETE_AGED} />
          <Box s={[3.48, 1.5, 0.4]} p={[0, 1.02, 0]} c={MB.signStone} />
          <SignBoard
            spec={{ en: 'Merlion Park', zh: '鱼尾狮公园', fg: MB.signText, bg: MB.signBacking }}
            p={[0, 1.11, 0.24]}
            w={3.42}
            h={1.12}
            frame={null}
          />
        </group>
      </StaticMerge>
      <NightLights />
      <SignGlow />
    </>
  )
}
