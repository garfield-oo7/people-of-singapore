'use client'

import { tenantSign } from '../shopSigns'
import { occupants, shopUnits } from './shopUnits'
import { MB } from './palette'
import * as T from 'three'
import { useMemo } from 'react'
import { C } from '@/lib/palette'
import { lampMat } from '../../materials'
import { Box, Cyl } from '../../world/kit'
import { RainTree } from '../../world/Trees'
import { StaticMerge } from '../../world/StaticMerge'
import { NightLights, SignBoard, SignGlow } from '../kit'
import { contours, islands } from '../field'
import { shoreField } from './shore'
import { cap, Geo, ribbon, walls } from '../build'
import { benches, FOUNTAIN, kiosk, nearHalf, driveWalks, approachHeight, jubilee, nearShore, stepSeats, plazaHeight, stepZone, STEP_H, STEP_N, STEP_W, parkSign, railSegments, trees, WATER, waterY } from './layout'
import { Sculpture } from './sculpt'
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

function groundGeometry() {
  const pave = new Geo(),
    base = new Geo(),
    edge = new Geo(),
    inlay = new Geo()
  base.color(MB.land)
  const farShore = shoreField(WATER, 1500, 5, { hole: nearHalf - 6, reach: 15 })
  for (const land of islands(contours(farShore, 1.5))) cap(base, land.outer, -0.12, true, undefined, land.holes)
  const derive = (fn: (d: number, z: number) => number): typeof nearShore => {
    const d = new Float32Array(nearShore.d.length)
    const n = nearShore.cols
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = fn(nearShore.d[j * n + i], stepZone(nearShore.x0 + i * nearShore.cell, nearShore.z0 + j * nearShore.cell))
    return { ...nearShore, d }
  }
  const top = STEP_N * STEP_W
  const near = contours(derive((d, z) => Math.min(d, Math.max(d - top, -z))), 0.08)
  for (const isl of islands(near)) cap(pave, isl.outer, 0, true, (p) => [p[0] / 1.6, p[1] / 1.6], isl.holes)
  const steps = edge
  for (let k = 0; k < STEP_N; k++) {
    const y = 0 - (STEP_N - k) * STEP_H
    const loops = contours(derive((d, z) => Math.min(d - k * STEP_W, z)), 0.08)
    steps.color(k % 2 ? MB.treadLight : MB.treadDark)
    for (const isl of islands(loops)) cap(steps, isl.outer, y, true, undefined, isl.holes)
    steps.color(MB.riser)
    for (const l of loops) walls(steps, l, k === 0 ? waterY - 0.8 : y - STEP_H, () => y)
  }
  for (const loop of near) walls(edge, loop, waterY - 0.22, () => -0.006)
  // Leave the north edge of the viewing pier and both sides of the promenade readable
  // from the water: warm coping stone above a darker tide mark.
  const rails = new Sculpture()
  function balustrade(a: Pt, b: Pt, start = 0, end = start) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz)
    const count = Math.ceil(len / 2.55)
    for (let i = 0; i < count; i++) {
      const h = start + (end - start) * i / count
      const x = a[0] + (dx * i) / count,
        z = a[1] + (dz * i) / count
      rails.rod([x, h, z], [x, h + 1.06, z], 0.086, MB.post, 0.073)
      rails.rod([x, h + 0.02, z], [x, h + 0.095, z], 0.14, MB.postBase)
    }
    for (const [y, r, color] of [
      [1.08, 0.075, MB.handrail],
      [0.72, 0.033, MB.crossrail],
      [0.39, 0.033, MB.crossrail],
    ] as const)
      rails.rod([a[0], start + y, a[1]], [b[0], end + y, b[1]], r, color)
  }
  for (const [a, b] of railSegments) {
    balustrade(a, b, plazaHeight(...a), plazaHeight(...b))
    inlay.color(MB.inlay)
    ribbon(inlay, [a, b], 0.46, 0.012, -0.2)
    inlay.color(MB.inlayDark)
    ribbon(inlay, [a, b], 0.16, 0.015, -0.72)
  }
  function deck(path: Pt[], half: number, height: (z: number) => number) {
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i]
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz)
      const nx = dz / len * half, nz = -dx / len * half
      const cuts = [0, 1, ...[-12, 12].map(z => (z - az) / dz).filter(t => t > 0 && t < 1)].sort((a, b) => a - b)
      for (let j = 1; j < cuts.length; j++) {
        const t = cuts[j-1], u = cuts[j]
        const x = ax + dx*t, z = az + dz*t, x1 = ax + dx*u, z1 = az + dz*u
        const y = height(z) + 0.025, y1 = height(z1) + 0.025
        edge.color(MB.bridgePaving).quad([x+nx,y,z+nz],[x1+nx,y1,z1+nz],[x1-nx,y1,z1-nz],[x-nx,y,z-nz],[0,1,0])
        for (const side of [-1, 1]) balustrade([x+nx*side,z+nz*side],[x1+nx*side,z1+nz*side],y,y1)
      }
    }
  }
  deck(jubilee, 3.05, () => 0)
  for (const path of driveWalks) deck(path, 2.15, approachHeight)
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
    ribbon(inlay, arc, r === 5.2 ? 0.16 : 0.08, 0.008)
  }
  return { base: base.build(), pave: pave.build(false), edge: edge.build(), inlay: inlay.build(), rails: rails.finish() }
}

function Kiosk() {
  return (
    <group position={[kiosk.x, 0, kiosk.z]} rotation={[0, kiosk.yaw, 0]}>
      <Box s={[3.75, 2.62, 8.4]} p={[0, 1.31, 0]} c={MB.kiosk} />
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
  return (
    <>
      <mesh geometry={g.base} receiveShadow>
        <meshStandardMaterial vertexColors />
      </mesh>
      <mesh geometry={g.pave} receiveShadow>
        <meshStandardMaterial map={tex} roughness={0.87} />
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
      <StaticMerge>
        {stepSeats.map(seat => <Box key={seat.z} s={[0.58, seat.h, seat.w]} p={[seat.x, plazaHeight(seat.x, seat.z) + seat.h / 2, seat.z]} c={MB.treadLight} />)}
        <Kiosk />
        {shopUnits.map(s => {
          const sign = tenantSign(occupants.get(s.key))
          return <group key={s.key} position={[s.x, 0, s.z]} rotation={[0, s.yaw, 0]}>
            <Box s={[s.w + 0.3, 2.85, 0.18]} p={[0, 1.43, 0]} c={MB.kioskGlass} />
            <Box s={[s.w + 0.5, 0.12, 1.05]} p={[0, 2.9, 0.42]} c={MB.trim} />
            {sign && <SignBoard spec={sign} w={s.w} h={0.64} p={[0, 3.34, 0.12]} />}
          </group>
        })}
        {benches.map((p, i) => (
          <Bench key={i} p={p} />
        ))}
        {trees.map(([x, z], i) => (
          <group key={i}>
            <Cyl rt={1.85} rb={1.71} h={0.43} p={[x, 0.22, z]} c={C.CONCRETE_WARM} />
            <Cyl rt={1.62} h={0.085} p={[x, 0.44, z]} c={MB.planter} />
            <RainTree p={[x, 0.4, z]} seed={361 + i} detail={3} s={0.92 + (i % 2) * 0.17} />
          </group>
        ))}
        {[
          [-16, -12],
          [5, -14],
          [27, -23],
          [15, 21],
          [-5, 38],
          [-29, 23],
        ].map(([x, z]) => (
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
