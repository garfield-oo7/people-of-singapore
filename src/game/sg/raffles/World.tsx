'use client'

import * as THREE from 'three'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Box, Cyl, LiteKit } from '../../world/kit'
import { StaticMerge } from '../../world/StaticMerge'
import { Portal } from '../../world/Portal'
import { RainTree } from '../../world/Trees'
import { cyl, plane } from '../../geometry'
import { lights, mat, roomGlassMat, texMat } from '../../materials'
import { grassTex, repeated } from '../../textures'
import { C } from '@/lib/palette'
import { DebugCam } from '../DebugCam'
import { SignBoard, SignGlow } from '../kit'
import { placesOf } from '../places'
import { tenantSign } from '../shopSigns'
import { occupants, shopUnits } from './shopUnits'
import { City } from './City'
import { Pavilion } from './Pavilion'
import { bronzePlinth, progress, inPark, RAFFLES_SEATS, lawnBeds, parkYaw, pavilions, plantedTrees, portal } from './layout'
import type { Pt } from '../osm'
import { RAFFLES_OSM } from './osm.generated'
import { arcadeEntrance } from './overrides'
import { R } from './palette'
import { bronzeSurface, progressRibbon } from './progress'
import { pavingY } from './streets'
import { countLampsAtMount, updateLampPools } from './lampPools'

const cimbPlaza = placesOf('raffles').find(({ id }) => id === 'osm:w171999336')?.name
const bniTower = placesOf('raffles').find(({ id }) => id === 'osm:w106193388')?.name
const arcadeName = placesOf('raffles').find(({ id }) => id === 'osm:w171999284')?.name
// The raised name sits centred on the lintel above the recess, facing the park.
const arcadePlate = (() => {
  const [[ax, az], [bx, bz]] = arcadeEntrance.edge
  const len = Math.hypot(bx - ax, bz - az)
  const nx = -(bz - az) / len,
    nz = (bx - ax) / len
  const y = (arcadeEntrance.height + arcadeEntrance.lintelTop) / 2
  return { p: [(ax + bx) / 2 + nx * 0.12, y, (az + bz) / 2 + nz * 0.12] as [number, number, number], yaw: Math.atan2(nx, nz) }
})()

function graniteSlabs() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = R.GRANITE_JOINT
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = R.GRANITE
  ctx.fillRect(1, 1, 126, 126)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(37, 236)
  map.anisotropy = 4
  return map
}
function Park() {
  const pavers = texMat('raffles-granite', graniteSlabs)
  const grass = texMat('raffles-turf', () => repeated(grassTex(), 4, 7))
  return (
    <>
      <group position={[-2.5, 0, 0]} rotation-y={parkYaw}>
        <mesh geometry={plane(44, 142)} position-y={pavingY.park} rotation-x={-Math.PI / 2} material={pavers} receiveShadow />
        {lawnBeds.map((b) => (
          <mesh
            key={b.u + ':' + b.v}
            position={[b.u, 0.077, b.v]}
            rotation-x={-Math.PI / 2}
            geometry={plane(b.width, b.length)}
            material={grass}
            receiveShadow
          />
        ))}
      </group>
      {RAFFLES_SEATS.map((s) => (
        <group key={s.x} position={[s.x, 0, s.z]} rotation-y={s.yaw}>
          <Box s={[s.w, 0.38, 0.48]} p={[0, 0.26, 0]} c={R.SEAT_FACE} />
          <Box s={[s.w, 0.06, 0.5]} p={[0, 0.48, 0]} c={R.SEAT_CAP} />
        </group>
      ))}
    </>
  )
}

function ProgressAndAdvancement() {
  const geometry = useMemo(() => progressRibbon(progress.bronze), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const metal = texMat('progress-bronze', bronzeSurface, { metal: 0.25, rough: 0.64 })
  metal.emissive.set(R.PATINA)
  metal.emissiveIntensity = 0.11
  const stone = mat(R.DRUM, { grade: false, emissive: R.DRUM, emissiveIntensity: 0.12 })
  return (
    <group position={[progress.x, pavingY.park, progress.z]}>
      <mesh geometry={cyl(progress.radius, progress.radius, 0.12, 64)} position-y={0.06} material={stone} receiveShadow />
      <mesh geometry={cyl(3.04, 3.04, progress.drum - 0.14, 64)} position-y={progress.drum / 2 + 0.05} material={stone} receiveShadow />
      <Cyl rt={3.07} h={0.04} p={[0, progress.drum - 0.02, 0]} c={R.SEAT_CAP} seg={64} />
      <group position-y={progress.drum}>
        <mesh geometry={geometry} material={metal} castShadow receiveShadow />
        {/* The open side looks into the relief of modern Singapore. */}
        {[1.2, 1.8, 2.15, 1.4, 2.65, 1.9, 1.3, 1.65, 0.85].map((h, i) => (
          <group key={i} rotation-y={-1.1 - i * 0.22}>
            <Box p={[0, h/2, 1.47]} s={[0.28, h, 0.42]} c={R.PATINA} />
            <Box p={[0, h + 0.04, 1.47]} s={[0.19, 0.08, 0.28]} c={R.BRONZE} />
            <Box p={[0, h*0.18, 1.04]} s={[0.23, h*0.36, 0.36]} c={R.BRONZE} />
          </group>
        ))}
      </group>
    </group>
  )
}
function ScrewPine({ side }: { side: number }) {
  return (
    <group position={[side * 6.85, 0.1, 8.9]}>
      {[0, 1, 2].map((i) => (
        <group key={i} position={[Math.cos(i * 2) * 0.78, 0, Math.sin(i * 2) * 0.78]} scale={0.72 + i * 0.16}>
          <Cyl rt={0.09} rb={0.15} h={1.54} p={[0, 0.77, 0]} c={R.BRONZE} />
          {Array.from({ length: 13 }, (_, j) => (
            <group key={j} rotation-y={j * 2.4} position-y={1.45}>
              <Cyl rt={0.009} rb={0.17} h={1.62} p={[0, 0.55, 0.47]} r={[0.5 + (j % 3) * 0.23, 0, 0]} c={R.PLANTER_GREEN} seg={3} />
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}
// R1: arching palm leaves above the lower spiky planting on Exit B's east lawn.
function ExitBPalms() {
  const frond = useMemo(() => {
    const vertices: number[] = []
    const indices: number[] = []
    for (let i = 0; i <= 8; i++) {
      const t = i / 8
      const halfWidth = 0.21 * Math.sin(Math.PI * t) + 0.008
      const y = 1.6 * Math.sin(Math.PI * t) - 0.85 * t
      vertices.push(-halfWidth, y, t * 2.4, 0, y + halfWidth, t * 2.4, halfWidth, y, t * 2.4)
      if (i === 8) break
      const a = 3 * i
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    return g
  }, [])
  useEffect(() => () => frond.dispose(), [frond])
  const leaf = useMemo(() => [R.PLANTER_GREEN, C.LEAF_MID].map((color) => new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide })), [])
  return (
    <group position={[7.8, 0.1, 8.5]}>
      {[[0, 0, 5.45], [1.45, -1.2, 4.15], [-0.55, -2.25, 4.75]].map(([x, z, height]) => (
        <group key={height} position={[x, 0, z]}>
          <Cyl rt={0.09} rb={0.16} h={height} p={[0, height / 2, 0]} c={R.BRONZE} />
          {Array.from({ length: 12 }, (_, j) => (
            <group key={j} position-y={height} rotation-y={j * 2.4 + height}>
              <mesh geometry={frond} material={leaf[j % 2]} rotation-x={-(j % 3) * 0.28} castShadow />
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}
function Sculptures() {
  return (
    <>
      <group position={[bronzePlinth.x, 0.08, bronzePlinth.z]} rotation-y={bronzePlinth.yaw}>
        <Box s={[bronzePlinth.width, 1.5, bronzePlinth.width]} p={[0, 0.75, 0]} c={R.RED_GRANITE} />
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.24, 2.16, 0]} rotation={[0, side * 0.42, side * 0.45]} material={mat(R.VERDIGRIS, { metal: 0.26 })} castShadow>
            <torusGeometry args={[0.59, 0.17, 7, 22, Math.PI * 1.65]} />
          </mesh>
        ))}
      </group>
      <ProgressAndAdvancement />
    </>
  )
}

const lamps: Pt[] = [-1, 1].flatMap((side) => [-21, -3, 19].map((v) => inPark(side * (v === -3 ? 3.1 : 5.6), v)))
function Repeated({ pts, geo, m, y }: { pts: Pt[]; geo: THREE.BufferGeometry; m: THREE.Material; y: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4()
    pts.forEach(([x, z], i) => ref.current.setMatrixAt(i, matrix.makeTranslation(x, y, z)))
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [pts, y])
  return <instancedMesh ref={ref} args={[geo, m, pts.length]} castShadow receiveShadow matrixAutoUpdate={false} />
}

function LampPosts() {
  const ironGeo = useMemo(() => {
    const parts = [
      cyl(0.16, 0.23, 0.64, 10).clone().translate(0, 0.39, 0),
      cyl(0.067, 0.11, 2.76, 10).clone().translate(0, 2.07, 0),
      cyl(0.22, 0.11, 0.17, 6).clone().translate(0, 3.51, 0),
      cyl(0.06, 0.33, 0.25, 6).clone().translate(0, 4.14, 0),
      cyl(0.013, 0.065, 0.17, 8).clone().translate(0, 4.34, 0),
    ]
    const merged = mergeGeometries(parts, false)!
    for (const part of parts) part.dispose()
    return merged
  }, [])
  useEffect(() => () => ironGeo.dispose(), [ironGeo])
  return (
    <>
      <Repeated pts={lamps} geo={ironGeo} m={mat(R.IRON)} y={0} />
      <Repeated pts={lamps} geo={cyl(0.28, 0.17, 0.44, 6)} m={roomGlassMat('warm')} y={3.8} />
    </>
  )
}

function LampPools() {
  const [counted] = useState(countLampsAtMount)
  const ref = useRef<THREE.Group>(null!)
  useFrame(() => updateLampPools(ref.current, lights.value, counted))
  return (
    <group ref={ref}>
      {[
        [1, -20],
        [-20, 3],
        [7, 8],
        [-6, 23],
      ].map(([x, z]) => (
        <pointLight key={z} position={[x, 3.5, z]} color={R.LAMP_LIGHT} distance={18} decay={1.5} />
      ))}
    </group>
  )
}
export function RafflesWorld() {
  return (
    <>
      {process.env.NODE_ENV !== 'production' && <DebugCam />}
      <City />
      <SignGlow />
      <StaticMerge>
        <LiteKit.Provider value>
          {/* the river, roads and lawns lie a few cm above this; `under` keeps them from striping in raised views */}
          <mesh geometry={plane(940, 940)} rotation-x={-Math.PI / 2} material={mat(R.GROUND, { under: true })} receiveShadow />
          {shopUnits.map(({ key, a, b, height, yaw }) => {
            const sign = tenantSign(occupants.get(key))
            if (!sign) return null
            const x = (a[0] + b[0]) / 2 + 0.2 * Math.sin(yaw)
            const z = (a[1] + b[1]) / 2 + 0.2 * Math.cos(yaw)
            return <SignBoard key={key} spec={sign} w={Math.hypot(b[0] - a[0], b[1] - a[1]) - 0.4}
              h={0.45} p={[x, height - 0.45, z]} r={[0, yaw, 0]} frame={null} />
          })}
          <group position={[22.72, 0, -11.225]} rotation-y={Math.atan2(-13.65, -1.3)}>
            <Box s={[5.1, 2.45, 0.22]} p={[-0.15, 6.72, 0.2]} c={R.CANOPY_GOLD} metal={0.35} />
            <Box s={[4.6, 1.7, 0.15]} p={[4.7, 4.8, 0.15]} c={R.IRON} />
            {Array.from({ length: 24 }, (_, i) => (
              <Box key={i} s={[0.042, 1.66, 0.06]} p={[2.5 + i * 0.19, 4.8, 0.25]} c={R.PAVILION_SLATE} />
            ))}
            {[-2.78, 2.42].map(x => (
              <Box key={x} s={[0.16, 5.6, 0.18]} p={[x, 2.8, 0.16]} c={R.IRON} />
            ))}
            {cimbPlaza && <SignBoard spec={{ en: cimbPlaza.toUpperCase(), bg: R.IRON, fg: R.CANOPY_GOLD, style: 'plate' }}
              w={3.84} h={0.8} p={[0, 4.85, 0.42]} frame={null} />}
            <Box s={[5.1, 0.1, 0.74]} p={[0, 4.33, 0.19]} c={R.CANOPY_GOLD} />
          </group>
          <group position={[27.3, 0, -3.15]} rotation-y={-0.68}>
            <Box s={[2.6, 0.18, 1.5]} p={[0, 4.08, -0.64]} c={R.IRON} />
            {bniTower && <SignBoard spec={{ en: bniTower.toUpperCase(), bg: R.IRON, fg: R.PAVILION_CORNICE, style: 'plate' }}
              w={2.24} h={0.48} p={[0, 3.76, 0]} frame={R.IRON} />}
          </group>
          {arcadeName && <SignBoard spec={{ en: arcadeName.toUpperCase(), bg: R.ARCADE_STONE, fg: R.IRON, style: 'plate' }}
            w={4.6} h={0.55} p={arcadePlate.p} r={[0, arcadePlate.yaw, 0]} frame={null} />}
          <Park />
          <Sculptures />
          <group position={[8.7, 0.1, -23.4]}>
            <Box s={[1.52, 0.82, 0.75]} p={[0, 0.72, 0]} c={R.PAVILION_IVORY} />
            {[-0.55, 0.55].map((x) => (
              <Cyl key={x} rt={0.22} h={0.79} seg={12} p={[x, 0.23, 0]} r={[Math.PI / 2, 0, 0]} c={R.IRON} />
            ))}
            <Cyl rt={0.035} h={2.5} p={[0, 1.26, 0]} c={R.IRON} />
            <Cyl rt={0.05} rb={1.4} h={0.52} seg={8} p={[0, 2.55, 0]} c={R.UMBRELLA_RUST} />
          </group>
          {pavilions.map((p) => (
            <group key={p.ref} position={[p.x, 0, p.z]} rotation-y={p.yaw}>
              <Pavilion code={p.ref} />
              {p.ref === 'B' && <ExitBPalms />}
              <ScrewPine side={p.ref === 'B' ? 1 : -1} />
            </group>
          ))}
          {plantedTrees.map(([x, z], i) => (
            <group key={i} position={[x, 0.08, z]} scale={[0.74, 1, 0.74]}>
              <RainTree p={[0, 0, 0]} s={0.82 + (i % 3) * 0.08} seed={13 + (i % 3)} detail={2} />
            </group>
          ))}
          {/* the mapped street and river trees: the lowest detail, and only the near ones cast shadows */}
          {RAFFLES_OSM.trees.map(({ x, z }, i) => (
            <RainTree key={'bank' + i} p={[x, 0.1, z]} s={1.05} seed={13 + (i % 3)} detail={1} shadow={Math.hypot(x, z) < 60} />
          ))}
          <group position={[8.2, 0.12, -31]}>
            <Cyl rt={0.15} rb={0.18} h={0.78} p={[0, 0.39, 0]} c={R.HYDRANT} />
            <Cyl rt={0.12} h={0.58} p={[0, 0.55, 0]} r={[0, 0, Math.PI / 2]} c={R.HYDRANT} />
          </group>
        </LiteKit.Provider>
      </StaticMerge>
      <LampPosts />
      <LampPools />
      <Portal pose={portal} />
    </>
  )
}
