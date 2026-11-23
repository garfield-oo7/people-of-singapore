'use client'

import * as THREE from 'three'
import { useLayoutEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Box, Cyl, LiteKit } from '../../world/kit'
import { StaticMerge } from '../../world/StaticMerge'
import { Portal } from '../../world/Portal'
import { Bush, RainTree } from '../../world/Trees'
import { chamferBox, cyl, plane } from '../../geometry'
import { lights, mat, roomGlassMat, texMat } from '../../materials'
import { grassTex, paverTex, repeated } from '../../textures'
import { Linkway } from '../kit'
import { City } from './City'
import { Pavilion, Board } from './Pavilion'
import { inPark, LINKWAYS, lawnBeds, parkYaw, pavilions, plantedTrees, portal } from './layout'
import { BENCH_U, BENCH_V, LUNCH_STOOL, LUNCH_TABLES } from './seats'
import type { Pt } from '../osm'
import { RAFFLES_OSM } from './osm.generated'
import { R } from './palette'

function Seat({ x, z, rot = 0 }: { x: number; z: number; rot?: number }) {
  return (
    <group position={[x, 0.11, z]} rotation={[0, rot, 0]}>
      {[-0.94, 0.94].map((x) => (
        <Box key={x} s={[0.28, 0.39, 0.61]} p={[x, 0.2, 0]} c={R.SEAT_LEG} />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <Box key={i} s={[2.45, 0.135, 0.135]} p={[0, 0.48, -0.235 + i * 0.155]} c={R.SEAT_SLAT} />
      ))}
      {[-1.09, 1.09].map((x) => (
        <Box key={x} s={[0.085, 0.28, 0.53]} p={[x, 0.59, 0]} c={R.ENAMEL} />
      ))}
    </group>
  )
}
function Park() {
  const pavers = texMat('raffles-granite', () => repeated(paverTex(), 53, 142), { rough: 0.9 })
  const grass = texMat('raffles-turf', () => repeated(grassTex(), 2.6, 4.8), { rough: 0.96 })
  return (
    <group position={[-2.5, 0.065, 0]} rotation={[0, parkYaw, 0]}>
      <mesh geometry={plane(44, 142)} rotation-x={-Math.PI / 2} material={pavers} receiveShadow />
      {lawnBeds.flatMap((z) =>
        [-1, 1].map((side) => (
          <group key={z + ':' + side} position={[side * 5.25, 0, z]}>
            <Box s={[7.55, 0.14, 15.4]} p={[0, 0.035, 0]} c={R.LAWN_KERB} radius={0.08} />
            <mesh geometry={plane(7.08, 14.94)} rotation-x={-Math.PI / 2} position-y={0.112} material={grass} receiveShadow />
          </group>
        )),
      )}
      {[-1, 1].map((s) => (
        <group key={s}>
          {BENCH_V.map((z) => (
            <Seat key={z} x={s * BENCH_U} z={z} rot={(s * Math.PI) / 2} />
          ))}
          {[-43, -26, -11, 9, 28, 46, 64].map((z) => (
            <group key={z} position={[s * 14.5, 0, z]}>
              <Box s={[3.6, 0.36, 3.6]} p={[0, 0.13, 0]} c={R.STONE} radius={0.15} />
              <Cyl rt={1.52} h={0.11} p={[0, 0.34, 0]} c={R.PLANTER_GREEN} seg={16} />
            </group>
          ))}
        </group>
      ))}
      <group position={[9.65, 0.1, -11.4]} rotation-y={-0.28}>
        <Box s={[3.9, 1.16, 0.34]} p={[0, 0.58, 0]} c={R.PARK_SIGN_PLINTH} />
        <Box s={[3.57, 0.96, 0.045]} p={[0, 0.67, 0.183]} c={R.ENAMEL} />
        <Board lines={['Raffles Place Park', '莱佛士坊公园']} w={3.52} h={0.9} p={[0, 0.66, 0.211]} />
      </group>
    </group>
  )
}
function Canteen() {
  return (
    <group position={[-22.8, 0.1, 3]} rotation-y={Math.PI / 2 + parkYaw}>
      <Box s={[6.4, 2.95, 2.85]} p={[0, 1.48, -0.2]} c={R.CANTEEN_WALL} />
      <Box s={[5.95, 1.67, 0.13]} p={[0, 1.66, 1.25]} c={R.CANTEEN_WINDOW} />
      <Box s={[6.12, 0.95, 0.71]} p={[0, 0.48, 1.38]} c={R.CANTEEN_COUNTER} />
      <Box s={[6.3, 0.13, 0.99]} p={[0, 0.99, 1.44]} c={R.STONE} />
      <Box s={[6.84, 0.2, 3.95]} p={[0, 3.02, 0.21]} c={R.CANTEEN_ROOF} />
      <Box s={[6.6, 0.78, 0.22]} p={[0, 2.75, 2.2]} c={R.CANTEEN_FASCIA} />
      <Board
        lines={['五叶茶室   FIVE LEAVES', 'KOPI    •    NASI CAMPUR    •    TEH TARIK']}
        w={6.48}
        h={0.73}
        p={[0, 2.75, 2.322]}
        bg={R.CANTEEN_SIGN}
      />
      <Board lines={['饭  ·  RICE SETS', 'Ginger chicken    $5.50']} w={2.48} h={0.68} p={[-1.42, 1.94, 1.34]} bg={R.MENU_RICE} fg={R.MENU_INK} />
      <Board lines={['KOPI  ·  茶', 'Kopi O    $1.40       Teh    $1.60']} w={2.48} h={0.68} p={[1.42, 1.94, 1.34]} bg={R.MENU_KOPI} fg={R.MENU_INK} />
      {[0.3, 0.56, 0.82].map((x) => (
        <group key={x} position={[x, 1.13, 1.47]}>
          <Cyl rt={0.1} rb={0.08} h={0.28} c={R.CUP} seg={10} />
          <Cyl rt={0.105} h={0.035} p={[0, 0.15, 0]} c={R.CUP_RIM} seg={10} />
        </group>
      ))}
      {[-2.4, -1.55, -0.7].map((x) => (
        <group key={x} position={[x, 1.11, 1.46]}>
          <Cyl rt={0.26} rb={0.2} h={0.18} c={R.BOWL} />
          <Cyl rt={0.17} h={0.06} p={[0, 0.1, 0]} c={R.BOWL_FOOD} />
        </group>
      ))}
      <Box s={[1.58, 0.61, 0.37]} p={[1.62, 1.37, 1.32]} c={R.CANTEEN_CABINET} />
      <Box s={[5.65, 0.1, 0.17]} p={[0, 2.32, 1.34]} material={roomGlassMat('warm')} />
    </group>
  )
}

function Arcade() {
  return (
    <group position={[18.7, 0, 3.5]} rotation-y={parkYaw}>
      <Box s={[4.5, 0.33, 36]} p={[0, 3.72, 0]} c={R.ARCADE_ROOF} />
      <Box s={[4.73, 0.12, 36.3]} p={[0, 3.94, 0]} c={R.ARCADE_ROOF_CAP} />
      {[-15, -9, -3, 3, 9, 15].map((z) => (
        <group key={z}>
          <Box s={[0.33, 3.66, 0.48]} p={[-1.9, 1.87, z]} c={R.ARCADE_COLUMN} />
          <Box s={[3.74, 0.08, 0.22]} p={[0, 3.48, z]} material={roomGlassMat('tube')} />
        </group>
      ))}
    </group>
  )
}
function LunchTables() {
  return (
    <>
      {LUNCH_TABLES.map(([x, z], i) => (
        <group key={z} position={[x, 0.1, z]}>
          <Cyl rt={0.07} h={2.95} p={[0, 1.48, 0]} c={R.BRASS} />
          <Cyl rt={0.09} rb={1.86} h={0.54} p={[0, 2.79, 0]} c={i ? R.UMBRELLA_OCHRE : R.UMBRELLA_RUST} seg={8} />
          <Cyl rt={1.86} h={0.12} p={[0, 2.46, 0]} c={R.UMBRELLA_UNDERSIDE} seg={8} />
          <Cyl rt={0.79} h={0.12} p={[0, 1.01, 0]} c={R.STONE} seg={16} />
          {[-1, 1].map((side) => (
            <group key={side}>
              <Cyl rt={0.12} h={0.45} p={[side * LUNCH_STOOL, 0.23, 0]} c={R.ENAMEL} />
              <Cyl rt={0.31} h={0.11} p={[side * LUNCH_STOOL, 0.49, 0]} c={R.STOOL_TOP} />
              <Cyl rt={0.076} rb={0.057} h={0.18} p={[side * 0.43, 1.16, 0.07]} c={R.TABLE_CUP} seg={8} />
            </group>
          ))}
        </group>
      ))}
    </>
  )
}
function Marker() {
  return (
    <group position={[7.7, 0.11, -16.2]} rotation-y={-0.22}>
      <Box s={[1.24, 2.61, 0.26]} p={[0, 1.31, 0]} c={R.ENAMEL} />
      <Board lines={['MRT', '地铁   ↓']} w={1.14} h={0.83} p={[0, 2.13, 0.141]} />
      <Board lines={['Exit B', '出入口']} w={1.13} h={0.65} p={[0, 1.31, 0.141]} bg={R.EXIT_BOARD_BG} fg={R.EXIT_BOARD_TEXT} />
      <Board lines={['© OpenStreetMap contributors', 'Map data · ODbL']} w={1.14} h={0.18} p={[0, 0.22, 0.141]} />
      <Board lines={['Raffles Place', '莱佛士坊']} w={1.14} h={0.49} p={[0, 0.72, 0.141]} />
    </group>
  )
}

const bollards: Pt[] = [-39, 38].flatMap((v) => [-19, -17, 17, 19].map((u) => inPark(u, v)))
// every ~20 m down both promenades, except the one that would stand in front of the portal
const lamps: Pt[] = [-1, 1].flatMap((s) => [-40, -20, 0, 20, 40].map((v) => inPark(s * 10.8, v))).filter(([x, z]) => Math.hypot(x - portal.x, z - portal.z) > 5)
function Repeated({ pts, geo, m, y }: { pts: Pt[]; geo: THREE.BufferGeometry; m: THREE.Material; y: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4()
    pts.forEach(([x, z], i) => ref.current.setMatrixAt(i, matrix.makeTranslation(x, y, z)))
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [pts, y])
  return <instancedMesh ref={ref} args={[geo, m, pts.length]} castShadow receiveShadow />
}

function LampPools() {
  const ref = useRef<THREE.Group>(null!)
  useFrame(() => {
    ref.current.visible = lights.value > 0.001
    ref.current.children.forEach((o) => {
      ;(o as THREE.PointLight).intensity = lights.value * 33
    })
  })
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
      <City />
      <StaticMerge>
        <LiteKit.Provider value>
          {/* the river, roads and lawns lie a few cm above this; `under` keeps them from striping in raised views */}
          <mesh geometry={plane(940, 940)} rotation-x={-Math.PI / 2} material={mat(R.GROUND, { under: true })} receiveShadow />
          <Park />
          <Arcade />
          <Canteen />
          <LunchTables />
          <Marker />
          {pavilions.flatMap((p) =>
            [-1, 1].map((side) => (
              <group key={p.ref + side} position={[p.x, 0, p.z]} rotation-y={p.yaw}>
                <Box s={[1.7, 0.38, 6.8]} p={[side * 6.75, 0.25, 7]} c={R.BED_KERB} />
                {[4.5, 6.2, 7.9, 9.6].map((z, i) => (
                  <Bush key={z} p={[side * 6.75, 0.46, z]} s={1.34} seed={i + 46} flower={R.BUSH_FLOWER} shadow={false} />
                ))}
              </group>
            )),
          )}
          {LINKWAYS.map(([a, b], i) => (
            <Linkway key={i} a={[a[0], a[1]]} b={[b[0], b[1]]} y={0.1} />
          ))}
          {pavilions.map((p) => (
            <group key={p.ref} position={[p.x, 0, p.z]} rotation-y={p.yaw}>
              <Pavilion code={p.ref} />
            </group>
          ))}
          {plantedTrees.map(([x, z], i) => (
            <RainTree key={i} p={[x, 0.3, z]} s={0.79 + (i % 3) * 0.12} seed={13 + (i % 3)} detail={2} />
          ))}
          {/* the mapped street and river trees: the lowest detail, and only the near ones cast shadows */}
          {RAFFLES_OSM.trees.map(({ x, z }, i) => (
            <RainTree key={'bank' + i} p={[x, 0.1, z]} s={1.05} seed={13 + (i % 3)} detail={1} shadow={Math.hypot(x, z) < 60} />
          ))}
          <group position={[-17, 0.1, -17]} rotation-y={0.25}>
            <Cyl rt={0.08} h={3.05} p={[0, 1.53, 0]} c={R.ENAMEL} />
            <Box s={[3.9, 0.53, 0.13]} p={[0, 2.82, 0]} c={R.ENAMEL} />
            <Board lines={['Raffles Place    莱佛士坊']} w={3.8} h={0.46} p={[0, 2.82, 0.076]} />
          </group>
        </LiteKit.Provider>
      </StaticMerge>
      <Repeated pts={bollards} geo={cyl(0.14, 0.18, 0.88, 10)} m={mat(R.BOLLARD)} y={0.54} />
      <Repeated pts={bollards} geo={cyl(0.15, 0.15, 0.085, 10)} m={mat(R.BRASS)} y={0.88} />
      <Repeated pts={lamps} geo={cyl(0.075, 0.13, 4.05, 10)} m={mat(R.ENAMEL)} y={2.1} />
      <Repeated pts={lamps} geo={cyl(0.24, 0.16, 0.41, 8)} m={roomGlassMat('warm')} y={4.21} />
      <Repeated pts={lamps} geo={chamferBox(0.55, 0.12, 0.55)} m={mat(R.ENAMEL)} y={4.47} />
      <LampPools />
      <Portal pose={portal} />
    </>
  )
}
