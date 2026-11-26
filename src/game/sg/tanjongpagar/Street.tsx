import { useMemo } from 'react'
import { canopyGeo } from '../../geometry'
import { BASE } from '../../layout'
import { leafMat, mat, roomGlassMat } from '../../materials'
import { Geo } from '../build'
import { C } from '@/lib/palette'
import { Box, Cyl } from '../../world/kit'
import { SignBoard, TileFloor } from '../kit'
import { ARC, CRAIG_VERGE, GF, type Frontage } from './layout'

export function StopPole({ code }: { code: string }) {
  return (
    <group>
      <Cyl rt={0.055} h={3.2} p={[0, 1.6, 0]} c={C.STEEL} />
      <SignBoard spec={{ en: code, sub: 'BUS STOP', bg: C.WALL_WHITE, fg: C.KERB_BLACK }} w={0.85} h={0.65} p={[0, 2.9, 0]} />
    </group>
  )
}

const gable = new Geo()
for (const x of [-3,3]) {
  gable.tri([x,2.57,-1.52],[x,2.57,1.52],[x,3.24,0], [x,0,0])
  gable.tri([x,2.57,-1.52],[x,2.57,1.52],[x,3.24,0], [-x,0,0])
}
const gableEnds = gable.build(false)

export function HeritageShelter() {
  return (
    <group>
      <mesh geometry={gableEnds} material={mat(C.WALL_WHITE)} castShadow receiveShadow />
      <TileFloor w={6.3} d={2.4} p={[0, 0.015, 0]} />
      {[-2.9, 2.9].flatMap((x) =>
        [-0.94, 0.94].map((z) => <Box key={x + ',' + z} s={[0.35, 2.65, 0.35]} p={[x, 1.325, z]} c={C.WALL_WHITE} />),
      )}
      {[-1.9, 1.9].map((x) => (
        <Box key={x} s={[2.4, 2.55, 0.2]} p={[x, 1.28, -0.94]} c={C.WALL_WHITE} />
      ))}
      <Box s={[1.4, 0.94, 0.2]} p={[0, 0.47, -0.94]} />
      <Box s={[1.4, 0.32, 0.2]} p={[0, 2.4, -0.94]} />
      <Box s={[4.2, 0.15, 0.5]} p={[0, 0.405, 0]} c={C.CONCRETE_AGED} />
      {[-1.65, 1.65].map((x) => (
        <Box key={x} s={[0.3, 0.36, 0.42]} p={[x, 0.18, 0]} c={C.CONCRETE_WARM} />
      ))}
      {[-1, 1].map((side) => (
        <group key={side} position={[0, 2.9, side * 0.74]} rotation={[side * 0.42, 0, 0]}>
          <Box s={[6.65, 0.15, 1.68]} c={C.ROOF_TILE} />
          {Array.from({ length: 35 }, (_, i) => (
            <Box key={i} s={[0.065, 0.07, 1.68]} p={[-3.23 + i * 0.19, 0.08, 0]} c={C.TERRACOTTA} radius={0} />
          ))}
          {[-2.8, -1.4, 0, 1.4, 2.8].map((x) => (
            <Box key={x} s={[0.12, 0.12, 1.65]} p={[x, -0.12, 0]} c={C.WOOD} />
          ))}
        </group>
      ))}
      {[-2.3, 0, 2.3].map((x) => (
        <group key={x} position={[x, 0, 1.5]}>
          <Cyl rt={0.085} h={0.7} p={[0, 0.35, 0]} c={C.CONCRETE_AGED} />
          <Cyl rt={0.09} h={0.17} p={[0, 0.56, 0]} c={C.KERB_YELLOW} />
          <Box s={[0.11, 0.034, 0.02]} p={[0, 0.56, 0.09]} r={[0, 0, 0.65]} c={C.KERB_BLACK} />
        </group>
      ))}
      <group position={[3.6, 0, 1]}>
        <StopPole code="05421" />
      </group>
    </group>
  )
}

export function ModernistFront({ f }: { f: Frontage }) {
  const bay = f.width / 3
  return (
    <group>
      {[0, 1, 2].map((i) => (
        <group key={i} position={[(i + 0.5) * bay, 1.72, -ARC + 0.08]}>
          <Box s={[bay - 0.18, 3.08, 0.06]} material={roomGlassMat(i === 1 ? 'warm' : 'tube')} />
          <Box s={[0.06, 3.12, 0.12]} c={C.GRILLE} />
        </group>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <Box key={i} s={[0.23, f.eave, 0.36]} p={[Math.min(f.width - 0.12, Math.max(0.12, i * bay)), f.eave / 2, 0]} c={f.wall} />
      ))}
      {[0, 1, 2].map((row) => (
        <group key={row} position={[0, GF + (row * (f.eave - GF)) / 3, 0]}>
          <Box s={[f.width, 0.22, 0.5]} p={[f.width / 2, 0.08, 0]} c={f.wall} />
          {[0, 1, 2].map((i) => (
            <group key={i} position={[(i + 0.5) * bay, 1.85, 0.05]}>
              <Box s={[bay - 0.38, 1.8, 0.12]} c={C.KERB_BLACK} />
              {[-0.25, 0.25].map((j) => (
                <Box key={j} s={[(bay - 0.62) / 2, 1.52, 0.05]} p={[j * (bay - 0.42), 0, 0.08]} c={C.GLASS} />
              ))}
            </group>
          ))}
        </group>
      ))}
      <SignBoard
        spec={{ en: '120', bg: C.SIGN_RED, fg: C.WALL_WHITE }}
        w={1.05}
        h={1.9}
        p={[0.12, 6.8, 0.55]}
        r={[0, Math.PI / 2, 0]}
      />
    </group>
  )
}

// A frond has a curved midrib and paired, drooping leaflets. The geometry is
// shared by every tree and rotated around the crownshaft.
function palmFrond() {
  const g = new Geo()
  const reach = 2.1
  const height = (t: number) => 1.7 * t - 2.15 * t * t
  for (let i = 0; i < 12; i++) {
    const t = i / 12,
      end = (i + 1) / 12
    g.quad(
      [-0.025, height(t), reach * t],
      [0.025, height(t), reach * t],
      [0.018, height(end), reach * end],
      [-0.018, height(end), reach * end],
      [0, 1, 0],
    )
    const width = 0.12 + 0.4 * Math.sin(Math.PI * t)
    for (const side of [-1, 1]) {
      const root: [number, number, number] = [0, height(t), reach * t]
      const blade: [number, number, number] = [side * width, height(t) - 0.28, reach * t + 0.39]
      const back: [number, number, number] = [0, height(end), reach * end]
      g.tri(root, blade, back, [0, 1, 0])
      g.tri(root, back, blade, [0, -1, 0])
    }
  }
  return g.build(false)
}
const frond = palmFrond()

// Narrow crownshaft palms in the planted strip in front of the west terraces.
export function StreetPalm() {
  return (
    <group>
      <Cyl rt={0.09} rb={0.2} h={8.0} p={[0, 4.3, 0]} c={C.CONCRETE_AGED} seg={8} />
      <Cyl rt={0.11} h={0.95} p={[0, 8.75, 0]} c={C.LEAF_MID} seg={8} />
      {Array.from({ length: 9 }, (_, i) => (
        <mesh
          key={i}
          geometry={frond}
          material={mat(i % 3 ? C.LEAF_MID : C.LEAF_DEEP)}
          position={[0, 9.2, 0]}
          rotation={[0.18 * Math.sin(i), 2.4 * i, 0]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  )
}

// A sedan's windscreen slopes down to its bonnet, steeper at the rear.
const cabin = new Geo()
const belt = [
  [-0.77, 0.84, 1.23],
  [0.77, 0.84, 1.23],
  [0.77, 0.84, -1.54],
  [-0.77, 0.84, -1.54],
] as const
const roof = [
  [-0.61, 1.45, 0.44],
  [0.61, 1.45, 0.44],
  [0.61, 1.45, -0.82],
  [-0.61, 1.45, -0.82],
] as const
for (let i = 0; i < 4; i++) {
  const j = (i + 1) % 4
  cabin.quad(
    [...belt[i]],
    [...belt[j]],
    [...roof[j]],
    [...roof[i]],
    [
      [0, 0, 1],
      [1, 0, 0],
      [0, 0, -1],
      [-1, 0, 0],
    ][i] as [number, number, number],
  )
}
const carGlass = cabin.build(false)

export function ParkedCar({ color }: { color: string }) {
  return (
    <group>
      <Box s={[1.68, 0.58, 4.1]} p={[0, 0.6, 0]} c={color} radius={0.12} />
      <mesh geometry={carGlass} material={mat(C.GLASS, { rough: 0.36, grade: false })} castShadow receiveShadow />
      {[-1, 1].map((side) => (
        <Box key={side} s={[0.055, 0.62, 0.095]} p={[side * 0.697, 1.15, -0.19]} r={[0, 0, side * 0.25]} c={C.GRILLE} />
      ))}
      <Box s={[1.24, 0.055, 1.28]} p={[0, 1.46, -0.19]} c={color} radius={0.04} />
      {[-0.82, 0.82].flatMap((x) =>
        [-1.27, 1.27].map((z) => (
          <Cyl key={x + ',' + z} rt={0.32} h={0.13} p={[x, 0.32, z]} r={[0, 0, Math.PI / 2]} c={C.KERB_BLACK} seg={12} />
        )),
      )}
      {[-0.58, 0.58].map((x) => (
        <Box key={x} s={[0.36, 0.13, 0.05]} p={[x, 0.69, 2.05]} c={C.WALL_WHITE} />
      ))}
    </group>
  )
}

/** Broad crowns along Tras Link and Craig Road share a low-detail canopy. */
export function ParkTree({seed}: {seed:number}) {
  const crown=useMemo(()=>{
    const blobs:number[][]=[[0,6.9,0,2.6]]
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3+seed*0.7
      blobs.push([Math.cos(a)*2.9,5.8+Math.sin(i+seed)*0.35,Math.sin(a)*2.9,2.4])
    }
    return canopyGeo(blobs,{seed:3070+seed,deep:C.LEAF_DEEP,mid:C.LEAF_MID,light:C.LEAF_LIGHT,detail:1})
  },[seed])
  return <>
    <Cyl rt={0.2} rb={0.34} h={4.7} p={[0,2.35,0]} c={C.TRUNK} seg={9}/>
    {[-1,1].map(s=><Cyl key={s} rt={0.1} rb={0.17} h={2.9} p={[s*.75,4.5,0]} r={[0,0,-s*.65]} c={C.TRUNK} seg={7}/>)}
    <mesh geometry={crown} material={leafMat()} receiveShadow />
  </>
}

export function CraigVergeShrubs() {
  const foliage = useMemo(() => CRAIG_VERGE.map((_, i) => canopyGeo(
    [[-0.49, 0.21, -0.05, 0.37], [-0.1, 0.31, 0.19, 0.47], [0.39, 0.23, -0.15, 0.46], [0.21, 0.13, 0.35, 0.35]],
    { seed: 5900 + i, deep: C.LEAF_DEEP, mid: C.LEAF_MID, light: C.LEAF_LIGHT, detail: 1, flat: 0.85 },
  )), [])
  return CRAIG_VERGE.map(({ x, z, hx, hz, height }, i) =>
    <mesh key={x} geometry={foliage[i]} material={leafMat()} position={[x, BASE + 0.035, z]} scale={[hx, height, hz]} receiveShadow />,
  )
}
