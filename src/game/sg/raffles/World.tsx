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
import type { Pt } from '../osm'
import { RAFFLES_OSM } from './osm.generated'

const brass = '#9B8761',
  enamel = '#345754',
  stone = '#D8D0BB'
function Seat({ x, z, rot = 0 }: { x: number; z: number; rot?: number }) {
  return (
    <group position={[x, 0.11, z]} rotation={[0, rot, 0]}>
      {[-0.94, 0.94].map((x) => (
        <Box key={x} s={[0.28, 0.39, 0.61]} p={[x, 0.2, 0]} c="#A3A294" />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <Box key={i} s={[2.45, 0.135, 0.135]} p={[0, 0.48, -0.235 + i * 0.155]} c="#986C47" />
      ))}
      {[-1.09, 1.09].map((x) => (
        <Box key={x} s={[0.085, 0.28, 0.53]} p={[x, 0.59, 0]} c={enamel} />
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
            <Box s={[7.55, 0.14, 15.4]} p={[0, 0.035, 0]} c="#ABB0A1" radius={0.08} />
            <mesh geometry={plane(7.08, 14.94)} rotation-x={-Math.PI / 2} position-y={0.112} material={grass} receiveShadow />
          </group>
        )),
      )}
      {[-1, 1].map((s) => (
        <group key={s}>
          {[-36, -18, -6, 6, 18, 36].map((z) => (
            <Seat key={z} x={s * 10.5} z={z} rot={(s * Math.PI) / 2} />
          ))}
          {[-43, -26, -11, 9, 28, 46, 64].map((z) => (
            <group key={z} position={[s * 14.5, 0, z]}>
              <Box s={[3.6, 0.36, 3.6]} p={[0, 0.13, 0]} c={stone} radius={0.15} />
              <Cyl rt={1.52} h={0.11} p={[0, 0.34, 0]} c="#779456" seg={16} />
            </group>
          ))}
        </group>
      ))}
      <group position={[9.65, 0.1, -11.4]} rotation-y={-0.28}>
        <Box s={[3.9, 1.16, 0.34]} p={[0, 0.58, 0]} c="#82938A" />
        <Box s={[3.57, 0.96, 0.045]} p={[0, 0.67, 0.183]} c={enamel} />
        <Board lines={['Raffles Place Park', '莱佛士坊公园']} w={3.52} h={0.9} p={[0, 0.66, 0.211]} />
      </group>
    </group>
  )
}
function Canteen() {
  return (
    <group position={[-22.8, 0.1, 3]} rotation-y={Math.PI / 2 + parkYaw}>
      <Box s={[6.4, 2.95, 2.85]} p={[0, 1.48, -0.2]} c="#C18A65" />
      <Box s={[5.95, 1.67, 0.13]} p={[0, 1.66, 1.25]} c="#42564D" />
      <Box s={[6.12, 0.95, 0.71]} p={[0, 0.48, 1.38]} c="#508577" />
      <Box s={[6.3, 0.13, 0.99]} p={[0, 0.99, 1.44]} c={stone} />
      <Box s={[6.84, 0.2, 3.95]} p={[0, 3.02, 0.21]} c="#9D6046" />
      <Box s={[6.6, 0.78, 0.22]} p={[0, 2.75, 2.2]} c="#9F5138" />
      <Board
        lines={['五叶茶室   FIVE LEAVES', 'KOPI    •    NASI CAMPUR    •    TEH TARIK']}
        w={6.48}
        h={0.73}
        p={[0, 2.75, 2.322]}
        bg="#9C4C34"
      />
      <Board lines={['饭  ·  RICE SETS', 'Ginger chicken    $5.50']} w={2.48} h={0.68} p={[-1.42, 1.94, 1.34]} bg="#EEE3BC" fg="#364A3F" />
      <Board lines={['KOPI  ·  茶', 'Kopi O    $1.40       Teh    $1.60']} w={2.48} h={0.68} p={[1.42, 1.94, 1.34]} bg="#E5D8B6" fg="#364A3F" />
      {[0.3, 0.56, 0.82].map((x) => (
        <group key={x} position={[x, 1.13, 1.47]}>
          <Cyl rt={0.1} rb={0.08} h={0.28} c="#C98748" seg={10} />
          <Cyl rt={0.105} h={0.035} p={[0, 0.15, 0]} c="#ECE2C8" seg={10} />
        </group>
      ))}
      {[-2.4, -1.55, -0.7].map((x) => (
        <group key={x} position={[x, 1.11, 1.46]}>
          <Cyl rt={0.26} rb={0.2} h={0.18} c="#D8C8A7" />
          <Cyl rt={0.17} h={0.06} p={[0, 0.1, 0]} c="#BB8544" />
        </group>
      ))}
      <Box s={[1.58, 0.61, 0.37]} p={[1.62, 1.37, 1.32]} c="#8D9F9A" />
      <Box s={[5.65, 0.1, 0.17]} p={[0, 2.32, 1.34]} material={roomGlassMat('warm')} />
    </group>
  )
}

function Arcade() {
  return (
    <group position={[18.7, 0, 3.5]} rotation-y={parkYaw}>
      <Box s={[4.5, 0.33, 36]} p={[0, 3.72, 0]} c="#B5BAB1" />
      <Box s={[4.73, 0.12, 36.3]} p={[0, 3.94, 0]} c="#D4DDD3" />
      {[-15, -9, -3, 3, 9, 15].map((z) => (
        <group key={z}>
          <Box s={[0.33, 3.66, 0.48]} p={[-1.9, 1.87, z]} c="#889594" />
          <Box s={[3.74, 0.08, 0.22]} p={[0, 3.48, z]} material={roomGlassMat('tube')} />
        </group>
      ))}
    </group>
  )
}
function LunchTables() {
  return (
    <>
      {[
        [-18.6, -8],
        [-20.4, 13],
      ].map(([x, z], i) => (
        <group key={z} position={[x, 0.1, z]}>
          <Cyl rt={0.07} h={2.95} p={[0, 1.48, 0]} c={brass} />
          <Cyl rt={0.09} rb={1.86} h={0.54} p={[0, 2.79, 0]} c={i ? '#C48452' : '#AF5F47'} seg={8} />
          <Cyl rt={1.86} h={0.12} p={[0, 2.46, 0]} c="#F0CC91" seg={8} />
          <Cyl rt={0.79} h={0.12} p={[0, 1.01, 0]} c={stone} seg={16} />
          {[-1, 1].map((side) => (
            <group key={side}>
              <Cyl rt={0.12} h={0.45} p={[side * 1.08, 0.23, 0]} c={enamel} />
              <Cyl rt={0.31} h={0.11} p={[side * 1.08, 0.49, 0]} c="#A46D4D" />
              <Cyl rt={0.076} rb={0.057} h={0.18} p={[side * 0.43, 1.16, 0.07]} c="#E9DEBF" seg={8} />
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
      <Box s={[1.24, 2.61, 0.26]} p={[0, 1.31, 0]} c={enamel} />
      <Board lines={['MRT', '地铁   ↓']} w={1.14} h={0.83} p={[0, 2.13, 0.141]} />
      <Board lines={['Exit B', '出入口']} w={1.13} h={0.65} p={[0, 1.31, 0.141]} bg="#F1DEAF" fg="#235050" />
      <Board lines={['© OpenStreetMap contributors', 'Map data · ODbL']} w={1.14} h={0.18} p={[0, 0.22, 0.141]} />
      <Board lines={['Raffles Place', '莱佛士坊']} w={1.14} h={0.49} p={[0, 0.72, 0.141]} />
    </group>
  )
}

const bollards: Pt[] = [-39, 38].flatMap((v) => [-19, -17, 17, 19].map((u) => inPark(u, v)))
const lamps: Pt[] = [-1, 1].flatMap((s) => [-40, -20, 0, 20, 40].map((v) => inPark(s * 10.8, v)))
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
        <pointLight key={z} position={[x, 3.5, z]} color="#FFE2AB" distance={18} decay={1.5} />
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
          <mesh geometry={plane(940, 940)} rotation-x={-Math.PI / 2} material={mat('#BAAF9C')} receiveShadow />
          <Park />
          <Arcade />
          <Canteen />
          <LunchTables />
          <Marker />
          {pavilions.flatMap((p) =>
            [-1, 1].map((side) => (
              <group key={p.ref + side} position={[p.x, 0, p.z]} rotation-y={p.yaw}>
                <Box s={[1.7, 0.38, 6.8]} p={[side * 6.75, 0.25, 7]} c="#BFBCAC" />
                {[4.5, 6.2, 7.9, 9.6].map((z, i) => (
                  <Bush key={z} p={[side * 6.75, 0.46, z]} s={1.34} seed={i + 46} flower="#CB8A78" shadow={false} />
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
            <Cyl rt={0.08} h={3.05} p={[0, 1.53, 0]} c={enamel} />
            <Box s={[3.9, 0.53, 0.13]} p={[0, 2.82, 0]} c={enamel} />
            <Board lines={['Raffles Place    莱佛士坊']} w={3.8} h={0.46} p={[0, 2.82, 0.076]} />
          </group>
        </LiteKit.Provider>
      </StaticMerge>
      <Repeated pts={bollards} geo={cyl(0.14, 0.18, 0.88, 10)} m={mat('#858C86')} y={0.54} />
      <Repeated pts={bollards} geo={cyl(0.15, 0.15, 0.085, 10)} m={mat(brass)} y={0.88} />
      <Repeated pts={lamps} geo={cyl(0.075, 0.13, 4.05, 10)} m={mat(enamel)} y={2.1} />
      <Repeated pts={lamps} geo={cyl(0.24, 0.16, 0.41, 8)} m={roomGlassMat('warm')} y={4.21} />
      <Repeated pts={lamps} geo={chamferBox(0.55, 0.12, 0.55)} m={mat(enamel)} y={4.47} />
      <LampPools />
      <Portal pose={portal} />
    </>
  )
}
