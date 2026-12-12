'use client'

import * as THREE from 'three'
import { useEffect, useMemo } from 'react'
import { Box, Cyl, type V3 } from '../../world/kit'
import { mat, roomGlassMat } from '../../materials'
import { fontVar, scriptFonts, useFontsReady } from '../../textures'
import { R } from './palette'

// Canvas lettering keeps the bilingual signs readable at kiosk distance. It waits for the sign fonts
// (useFontsReady) and frees its canvas texture and material when the board unmounts.
export function Board({ lines, w, h, p, bg = R.BOARD_BG, fg = R.BOARD_TEXT }: { lines: string[]; w: number; h: number; p: V3; bg?: string; fg?: string }) {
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
    const half = [
      [0.5, 0.03],
      [0.47, 0.07],
      [0.46, 0.18],
      [0.4, 0.18],
      [0.39, 0.24],
      [0.23, 0.48],
      [0.21, 0.48],
      [0.21, 0.64],
      [0.18, 0.64],
      [0.16, 0.61],
      [0.045, 0.82],
      [0.025, 0.87],
      [0.02, 0.93],
      [0, 0.93],
    ]
    for (const [x, y] of half) s.lineTo(-x * w, y * h)
    for (const [x, y] of half.slice().reverse()) s.lineTo(x * w, y * h)
    s.lineTo(w / 2, 0)
    s.closePath()
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 1 })
  }, [w, h, depth])
  useEffect(() => () => geo.dispose(), [geo])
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
      {[-1, 1].map((side) => (
        <Box key={side} s={[5.75, 0.2, 21.3]} p={[side * 2.69, 5.66, 0]} r={[0, 0, -side * 0.33]} c={R.PAVILION_ROOF} />
      ))}
      <Box s={[10.2, 3.2, 0.3]} p={[0, 1.65, -9.9]} c={R.PAVILION_SLATE} />
      <Box s={[7.3, 2.65, 0.1]} p={[0, 1.55, 7.1]} c={R.PAVILION_RECESS} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box s={[0.45, 4.4, 20.65]} p={[side * 5.1, 2.47, -0.46]} c={R.PAVILION_RELIEF} />
          {Array.from({ length: 9 }, (_, i) => (
            <Box key={i} s={[0.5, 0.43, 20.68]} p={[side * 5.1, 0.72 + i * 0.46, -0.46]} c={R.PAVILION_IVORY} />
          ))}
          <Box s={[0.61, 0.42, 20.84]} p={[side * 5.1, 0.41, -0.46]} c={R.PAVILION_PLINTH} />
          <Box s={[0.13, 1.5, 2.2]} p={[side * 5.42, 2.54, 4.3]} material={roomGlassMat('tube')} />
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
      <group position-y={5.29} scale-y={1.36}>
        <Gable w={11.22} h={3.15} y={0} z={10.32} depth={0.39} c={R.PAVILION_IVORY} />
        <Gable w={9.88} h={2.69} y={0.14} z={10.74} depth={0.035} c={R.PAVILION_RELIEF} />
        {[-2.12, -1.28, -0.42, 0.42, 1.28, 2.12].map((x) => (
          <group key={x}>
            <Box s={[0.14, 1.51, 0.2]} p={[x, 0.92, 10.92]} c={R.PAVILION_CORNICE} />
            <Cyl rt={0.045} rb={0.15} h={0.19} p={[x, 1.75, 10.93]} c={R.PAVILION_IVORY} />
          </group>
        ))}
        {[-0.85, 0, 0.85].map((x) => (
          <mesh key={x} position={[x, 1.1, 11.04]} material={mat(R.PAVILION_CORNICE)}>
            <torusGeometry args={[0.17, 0.045, 6, 16]} />
          </mesh>
        ))}
        {[-1, 1].flatMap((side) =>
          [2.7, 3.32].map((x) => (
            <mesh key={side * x} position={[side * x, 0.42, 10.94]} rotation-z={Math.PI} material={mat(R.PAVILION_CORNICE)} scale={[1, 0.62, 1]}>
              <torusGeometry args={[0.31, 0.042, 5, 12, Math.PI]} />
            </mesh>
          )),
        )}
        {Array.from({ length: 19 }, (_, i) => (
          <Cyl key={i} rt={0.066} rb={0.09} h={0.35} p={[(i - 9) * 0.22, 0.16, 10.98]} c={R.PAVILION_RELIEF} />
        ))}
        {[-2.32, 0, 2.32].map((x) => {
          const y = x === 0 ? 2.91 : 2.03
          return (
            <group key={x} position={[x, y, 10.55]}>
              <Cyl rt={0.16} rb={0.23} h={0.32} c={R.PAVILION_IVORY} />
              <mesh position-y={0.26} material={mat(R.PAVILION_RELIEF)}>
                <sphereGeometry args={[0.17, 9, 6]} />
              </mesh>
              {x === 0 && <Cyl rt={0.012} rb={0.095} h={0.83} p={[0, 0.81, 0]} c={R.PAVILION_SLATE} />}
            </group>
          )
        })}
      </group>
      <Box s={[10.3, 1.39, 0.1]} p={[0, 3.9, 10.38]} c={R.CLERESTORY} />
      {[-4.7, -3.5, -1.15, 1.15, 3.5, 4.7].map((x) => (
        <Box key={x} s={[0.04, 1.4, 0.12]} p={[x, 3.9, 10.39]} c={R.PAVILION_RELIEF} />
      ))}
      <Board lines={['Raffles Place  ·  Exit ' + code]} w={2.32} h={0.3} p={[0, 3.64, 10.46]} bg={R.PAVILION_SLATE} />
      <Board lines={['© OpenStreetMap contributors · ODbL']} w={1} h={0.1} p={[5.18, 1.34, 10.96]} />
    </group>
  )
}
