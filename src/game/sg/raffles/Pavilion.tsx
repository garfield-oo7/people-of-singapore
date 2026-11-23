'use client'

import * as THREE from 'three'
import { useEffect, useMemo } from 'react'
import { Box, Cyl, type V3 } from '../../world/kit'
import { roomGlassMat } from '../../materials'
import { fontVar, scriptFonts, useFontsReady } from '../../textures'
import { R } from './palette'

// Canvas lettering keeps the bilingual signs readable at kiosk distance. It waits for the sign fonts
// (useFontsReady) and frees its canvas texture and material when the board unmounts.
export function Board({
  lines,
  w,
  h,
  p,
  bg = R.BOARD_BG,
  fg = R.BOARD_TEXT,
}: {
  lines: string[]
  w: number
  h: number
  p: V3
  bg?: string
  fg?: string
}) {
  useFontsReady()
  const key = lines.join('\n')
  const material = useMemo(() => {
    const font = `${fontVar('--font-body')}, ${scriptFonts()}`
    const cv = document.createElement('canvas')
    cv.width = 1024
    cv.height = Math.min(1536, Math.max(96, Math.round((1024 * h) / w)))
    const ctx = cv.getContext('2d')!
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, cv.width, cv.height)
    ctx.fillStyle = fg
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const rows = key.split('\n')
    rows.forEach((line, i) => {
      const y = rows.length === 1 ? 0.51 : i === 0 ? 0.35 : 0.74
      ctx.font = `${i === 0 ? 700 : 600} ${cv.height * (rows.length === 1 ? 0.64 : i === 0 ? 0.46 : 0.27)}px ${font}`
      ctx.fillText(line, 512, y * cv.height, cv.width * 0.92)
    })
    const map = new THREE.CanvasTexture(cv)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: R.BOARD_GLOW, roughness: 0.82 })
  }, [key, w, h, bg, fg])
  useEffect(() => () => (material.map?.dispose(), material.dispose()), [material])
  return (
    <mesh position={p} material={material}>
      <planeGeometry args={[w, h]} />
    </mesh>
  )
}

function Gable({ w, h, z, y, depth, c }: { w: number; h: number; z: number; y: number; depth: number; c: string }) {
  const geo = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-w / 2, 0)
    s.lineTo(0, h)
    s.lineTo(w / 2, 0)
    s.closePath()
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 1 })
  }, [w, h, depth])
  return (
    <mesh geometry={geo} position={[0, y, z]} castShadow>
      <meshStandardMaterial color={c} />
    </mesh>
  )
}

export function Pavilion({ code }: { code: string }) {
  return (
    <group>
      <Box s={[10.8, 0.22, 21.8]} p={[0, 0.17, 0]} c={R.PAVILION_PLINTH} />
      <Box s={[10.9, 0.32, 21.9]} p={[0, 4.58, 0]} c={R.PAVILION_IVORY} />
      <Box s={[10.65, 0.23, 20.9]} p={[0, 4.87, 0]} c={R.PAVILION_ROOF} />
      <Box s={[10.2, 3.2, 0.3]} p={[0, 1.65, -9.9]} c={R.PAVILION_SLATE} />
      <Box s={[7.3, 2.65, 0.1]} p={[0, 1.55, 7.1]} c={R.PAVILION_RECESS} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box s={[0.28, 1, 21.1]} p={[side * 5.25, 0.68, 0]} c={R.PAVILION_IVORY} />
          {[-9.8, -4.9, 0, 4.9, 10.4].map((z) => (
            <Box key={z} s={[0.46, 4.5, 0.48]} p={[side * 5.15, 2.36, z]} c={R.PAVILION_IVORY} />
          ))}
          <Box s={[0.11, 0.15, 20]} p={[side * 4.97, 1.3, 0.1]} c={R.PAVILION_SLATE} />
          <Box s={[0.3, 0.37, 5.1]} p={[side * 3.7, 0.78, 8.1]} r={[-0.18, 0, 0]} c={R.PAVILION_STAIR_CHEEK} />
        </group>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <Box key={i} s={[8.8, 0.13, 1.1]} p={[0, 0.18 + i * 0.115, 11.6 - i * 0.62]} c={R.PAVILION_STEP} />
      ))}
      {[-5.18, -1.99, 1.99, 5.18].map((x) => (
        <group key={x} position={[x, 0, 10.59]}>
          <Box s={[0.72, 4.45, 0.71]} p={[0, 2.45, 0]} c={R.PAVILION_IVORY} />
          <Box s={[0.84, 0.98, 0.85]} p={[0, 0.72, 0.02]} c={R.PAVILION_RELIEF} />
          <Box s={[0.95, 0.24, 0.93]} p={[0, 4.44, 0]} c={R.PAVILION_CORNICE} />
          <Cyl rt={0.14} h={0.07} p={[0, 4.12, 0.38]} r={[Math.PI / 2, 0, 0]} c={R.PAVILION_RELIEF} seg={12} />
        </group>
      ))}
      <Box s={[11.35, 0.48, 0.9]} p={[0, 4.91, 10.55]} c={R.PAVILION_IVORY} />
      <Box s={[11.55, 0.15, 1.03]} p={[0, 5.24, 10.55]} c={R.PAVILION_CORNICE} />
      <Gable w={11.22} h={3.15} y={5.29} z={10.32} depth={0.39} c={R.PAVILION_IVORY} />
      <Gable w={9.88} h={2.69} y={5.43} z={10.74} depth={0.035} c={R.PAVILION_RELIEF} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box s={[6.43, 0.13, 0.23]} p={[side * 2.77, 6.91, 10.78]} r={[0, 0, side * -0.507]} c={R.PAVILION_CORNICE} />
          <Box s={[2.63, 0.12, 0.22]} p={[side * 3.69, 5.67, 10.81]} c={R.PAVILION_CORNICE} />
        </group>
      ))}
      {[-1.48, -0.49, 0.49, 1.48].map((x) => (
        <group key={x} position={[x, 6.12, 11.1]}>
          <mesh rotation-z={Math.PI / 4}>
            <torusGeometry args={[0.2, 0.055, 5, 12]} />
            <meshStandardMaterial color={R.PAVILION_CORNICE} />
          </mesh>
          <Box s={[0.38, 0.07, 0.12]} p={[0, -0.4, -0.02]} c={R.PAVILION_RELIEF} />
        </group>
      ))}
      <Box s={[4.38, 0.16, 0.3]} p={[0, 6.87, 10.97]} c={R.PAVILION_CORNICE} />
      <Box s={[4.08, 1.35, 0.25]} p={[0, 6.07, 10.88]} c={R.PAVILION_IVORY} />
      {[-1.9, -0.96, 0, 0.96, 1.9].map((x) => (
        <group key={x}>
          <Box s={[0.14, 1.48, 0.27]} p={[x, 6.07, 11.01]} c={R.PAVILION_CORNICE} />
          <Cyl rt={0.16} h={0.06} p={[x * 0.74, 6.25, 11.05]} r={[Math.PI / 2, 0, 0]} c={R.PAVILION_RELIEF} seg={10} />
        </group>
      ))}
      {[-5.38, -2.03, 0, 2.03, 5.38].map((x) => {
        const y = 8.46 - Math.abs(x) * 0.56
        return (
          <group key={x}>
            <Cyl rt={0.11} rb={0.19} h={0.42} p={[x, y + 0.12, 10.51]} c={R.PAVILION_IVORY} />
            <Cyl rt={0.025} rb={0.13} h={0.34} p={[x, y + 0.47, 10.51]} c={R.PAVILION_CORNICE} />
          </group>
        )
      })}
      <Box s={[8.32, 0.86, 0.26]} p={[0, 3.66, 10.57]} c={R.PAVILION_SLATE} />
      <Board lines={['MRT   Raffles Place', '莱佛士坊     •     Exit ' + code]} w={8.13} h={0.78} p={[0, 3.66, 10.712]} />
      <Box s={[8.4, 0.1, 0.3]} p={[0, 3.17, 10.57]} material={roomGlassMat('warm')} />
    </group>
  )
}
