import { useEffect, useMemo } from 'react'
import { roomGlassMat } from '../../materials'
import { Box, type V3 } from '../../world/kit'
import { Geo } from '../build'
import { SignBoard } from '../kit'
import { mosque } from './layout'
import { paint as p } from './palette'

// A low-sided lathe keeps the warm highlights on the gold domes. The black
// reveal below each dome evokes the rings of dark glass bottle ends.
function buildMosque() {
  const g = new Geo(),
    windows = new Geo()
  function drum(x: number, z: number, y: number, r: number, top: number, rt: number, c: string, n = 12) {
    const point = (i: number, radius: number, h: number): V3 => [
      x + radius * Math.sin((i * 2 * Math.PI) / n),
      h,
      z + radius * Math.cos((i * 2 * Math.PI) / n),
    ]
    g.color(c)
    for (let i = 0; i < n; i++) {
      g.quad(point(i, r, y), point(i + 1, r, y), point(i + 1, rt, top), point(i, rt, top))
    }
  }
  function dome(x: number, z: number, base: number, radius: number) {
    const n = radius > 2 ? 32 : 10
    const profile = [
      [0.8, -0.22],
      [0.86, -0.04],
      [0.89, 0],
      [0.96, 0.13],
      [1, 0.32],
      [0.98, 0.49],
      [0.89, 0.7],
      [0.71, 0.89],
      [0.28, 1.12],
      [0.04, 1.31],
    ]
    for (let i = 1; i < profile.length; i++) {
      const [r, y] = profile[i - 1],
        [rt, top] = profile[i]
      drum(x, z, base + radius * y, radius * r, base + radius * top, radius * rt, i === 1 ? p.shadow : i < 4 ? p.ochre : p.gold, n)
    }
    const finial = base + radius * 1.31
    drum(x, z, finial, radius * 0.045, finial + radius * 0.23, 0.035, p.ochre)
    if (radius <= 2) return
    // The gilded crescent above the main domes reads against the sky from Bussorah Street.
    for (const y of [0.28, 1.18]) {
      drum(x, z, finial+y-0.18, 0.1, finial+y, 0.34, p.gold)
      drum(x, z, finial+y, 0.34, finial+y+0.18, 0.1, p.ochre)
    }
    const arc = (i: number, inner: boolean, dz: number): V3 => {
      const angle = Math.PI * (0.77 + i * 1.46 / 24)
      const r = inner ? 0.65 : 0.82
      return [x + Math.cos(angle) * r, finial + 2.67 + Math.sin(angle) * r + (inner ? 0.22 : 0), z + dz]
    }
    for (let i = 0; i < 24; i++) {
      for (const dz of [-0.08, 0.08]) {
        g.color(p.gold).quad(arc(i,false,dz), arc(i+1,false,dz), arc(i+1,true,dz), arc(i,true,dz), [0,0,dz])
      }
      for (const inner of [true, false]) {
        const a = arc(i, inner, -0.08), b = arc(i+1, inner, -0.08)
        g.color(p.ochre).quad(a, b, arc(i+1,inner,0.08), arc(i,inner,0.08), [0, inner ? 1 : -1, 0])
      }
    }
  }
  function arch(x: number, y: number, z: number, w: number, h: number, mesh: Geo, color: string, side = 0) {
    const v = (u: number, height: number): V3 => side
      ? [side * z, y + height * h, x - side * u * w]
      : [x + u * w, y + height * h, z]
    const edge = [
      [-0.5, 0],
      [0.5, 0],
      [0.5, 0.63],
      [0.46, 0.76],
      [0.33, 0.88],
      [0, 1],
      [-0.33, 0.88],
      [-0.46, 0.76],
      [-0.5, 0.63],
    ]
    mesh.color(color)
    for (let i = 1; i < edge.length - 1; i++) {
      mesh.tri(v(-0.5, 0), v(edge[i][0], edge[i][1]), v(edge[i + 1][0], edge[i + 1][1]))
    }
  }
  for (const z of [-15, 15]) {
    drum(0, z, 10, 8, 15, 7.5, p.limewash, 32)
    drum(0, z, 14.7, 7.6, 15, 7.9, p.ochre, 32)
    dome(0, z, 16.8, 9.3)
    for (const x of [-14, 14]) {
      const corner = Math.sign(z) * 22.8
      drum(x, corner, 0, 2.1, 15, 1.86, p.sandstone, 8)
      drum(x, corner, 14.8, 2, 15.6, 2.45, p.limewash, 8)
      drum(x, corner, 15.6, 2.45, 16.3, 2.45, p.jade, 8)
      drum(x, corner, 16.3, 2.45, 16.6, 1.44, p.limewash, 8)
      drum(x, corner, 16.6, 1.44, 20.6, 1.34, p.limewash, 8)
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4
        const at = (u: number, y: number): V3 => [x + Math.sin(a)*1.34 + u*Math.cos(a), y, corner + Math.cos(a)*1.34 - u*Math.sin(a)]
        g.color(p.shadow).quad(at(-0.23,17.1), at(0.23,17.1), at(0.23,19.6), at(-0.23,19.6))
        g.tri(at(-0.23,19.6), at(0.23,19.6), at(0,19.92))
      }
      drum(x, corner, 20.1, 1.42, 20.42, 1.65, p.ochre, 8)
      dome(x, corner, 20.7, 1.65)
    }
  }
  for (const side of [-1, 1]) {
    // Continue the arched window bays along the elevations seen from Arab Street.
    for (let z = -18; z <= 18; z += 4) {
      for (const y of [0.55, 5.7]) {
        arch(z, y, 16.05, 2.86, 4.5, g, p.limewash, side)
        arch(z, y, 16.1, 2.36, 4.1, g, p.jade, side)
        arch(z, y, 16.15, 1.94, 3.84, windows, p.shadow, side)
      }
    }
    for (let i = 0; i < 3; i++) {
      const x = side * (5.7 + i * 2.55)
      for (const y of [0.5, 5.7]) {
        arch(x, y, 25.08, 2.32, 4.55, g, p.limewash)
        arch(x, y, 25.12, 1.85, 4.18, g, p.jade)
        arch(x, y, 25.16, 1.51, 3.96, windows, p.shadow)
      }
    }
    drum(4.1 * side, 26.2, 11, 0.85, 15, 0.8, p.limewash, 8)
    dome(4.1 * side, 26.2, 15, 0.9)
  }
  arch(0, 0, 27.05, 7.65, 11.85, g, p.ochre)
  arch(0, 0, 27.1, 7.15, 11.4, g, p.jade)
  arch(0, 0, 27.15, 6.65, 10.95, g, p.limewash)
  arch(0, 0, 27.2, 6.1, 10.4, g, p.shadow)
  for (let i = -1; i <= 1; i++) arch(i * 1.8, 0.3, 27.3, 1.45, 4.32, windows, p.glass)
  return { body: g.build(), glass: windows.build(false) }
}

export function Mosque() {
  const { body, glass } = useMemo(buildMosque, [])
  useEffect(
    () => () => {
      body.dispose()
      glass.dispose()
    },
    [body, glass],
  )
  return (
    <group position={[mosque.x, 0, mosque.z]} rotation-y={mosque.yaw}>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.55} />
      </mesh>
      <mesh geometry={glass} material={roomGlassMat('warm')} />
      <Box s={[32, 11, 50]} p={[0, 5.5, 0]} c={p.sandstone} />
      <Box s={[32.4, 0.62, 50.4]} p={[0, 11, 0]} c={p.limewash} />
      <Box s={[32.2, 0.48, 50.2]} p={[0, 5.25, 0]} c={p.limewash} />
      <Box s={[8.8, 13, 3]} p={[0, 6.5, 25.5]} c={p.limewash} />
      <Box s={[9, 0.4, 3.4]} p={[0, 13.2, 25.5]} c={p.ochre} />
      <SignBoard
        p={[0, 5.95, 27.42]}
        spec={{ en: mosque.name, style: 'plate', fg: p.limewash, bg: p.jade }}
        h={1.05}
        w={5.5}
        frame={p.gold}
      />
    </group>
  )
}
