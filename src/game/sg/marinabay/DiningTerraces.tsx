import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Group } from 'three'
import { lampMat, lights } from '../../materials'
import { Bush } from '../../world/Trees'
import { Box, Cyl } from '../../world/kit'
import { SignBoard } from '../kit'
import { brewerkz, brewerkzTables, jypsy, jypsyPosts, jypsyStep, jypsyTables, ramp, rampRise, terraceYaw } from './terraceLayout'
import { brewerkzName } from './shopUnits'
import { MB } from './palette'

// The March daylight views show blinds down. The operator's evening photograph shows them raised.
export function BrewerkzBlinds() {
  const blinds = useRef<Group>(null)
  useFrame(() => {
    if (blinds.current) blinds.current.scale.y = 1 - 0.93 * lights.value
  })
  return <group position={[brewerkz.x, 2.85, brewerkz.z]} rotation-y={terraceYaw}>
    <group ref={blinds}>
      <Box s={[2.95, 2.4, 0.07]} p={[1.56, -1.2, -0.045]} c={MB.slabA} />
      <Box s={[1.14, 2.4, 0.07]} p={[-2.46, -1.2, -0.045]} c={MB.slabA} />
      {[-1, 1].map(side => <Box key={side} s={[0.07, 2.4, brewerkz.length]}
        p={[side * brewerkz.width / 2, -1.2, -brewerkz.length / 2]} c={MB.slabA} />)}
    </group>
  </group>
}

export function DiningTerraces() {
  return <>
    <group position={[brewerkz.x, 0, brewerkz.z]} rotation-y={terraceYaw}>
      <Box s={[brewerkz.width, 0.34, brewerkz.length]} p={[0, 3.02, -brewerkz.length / 2]} c={MB.benchFrame} />
      {[-1, 1].map(side => <group key={side}>
        <Box s={[0.14, 0.42, brewerkz.length]} p={[side * brewerkz.width / 2, 0.51, -brewerkz.length / 2]} c={MB.benchFrame} />
        {[-brewerkz.length, -brewerkz.length / 2, 0].map(z =>
          <Box key={z} s={[0.15, 2.92, 0.15]} p={[side * brewerkz.width / 2, 1.46, z]} c={MB.benchFrame} />)}
      </group>)}
      <Box s={[brewerkz.width, rampRise, brewerkz.length]} p={[0, rampRise / 2, -brewerkz.length / 2]} c={MB.timber} />
      {[[1.46, 3.3], [-2.46, 1.18]].map(([x, width]) => <Box key={x}
        s={[width, 0.42, 0.18]} p={[x, 0.51, 0]} c={MB.benchFrame} />)}
      {brewerkzTables.map(z => <group key={z}>
        <Box s={[1.65, 0.1, 0.85]} p={[0.9, 1.12, z]} c={MB.timber} />
        <Box s={[0.18, 0.72, 0.38]} p={[0.9, 0.72, z]} c={MB.benchFrame} />
        {[-1, 1].map(side => <Box key={side} s={[1.55, 0.45, 0.38]}
          p={[0.9, 0.58, z + side * 0.72]} c={MB.deckGold} />)}
        <Box s={[1.65, 0.04, 0.055]} p={[0.9, 2.84, z]} material={lampMat()} />
      </group>)}
      {[-1, 1].map(side => <Box key={side} s={[0.022, 2.13, 0.02]}
        p={[side * 0.182, 1.74, 0.128]} material={lampMat()} />)}
      <Box s={[0.46, 2.86, 0.19]} p={[0, 1.43, 0]} c={MB.benchFrame} />
      <Box s={[ramp.width, 0.08, Math.hypot(ramp.length, rampRise)]}
        p={[ramp.x, rampRise / 2 - 0.04, ramp.length / 2]} r={[ramp.tilt, 0, 0]} c={MB.slabB} />
      {[-1, 1].map(side => <group key={side} position-x={ramp.x + side * ramp.width / 2}>
        <Box s={[0.045, 0.052, Math.hypot(ramp.length, rampRise)]}
          p={[0, 0.88 + rampRise / 2, ramp.length / 2]} r={[ramp.tilt, 0, 0]} c={MB.handrail} />
        {[0, 0.5, 1].map(t => <Cyl key={t} rt={0.025} h={0.88}
          p={[0, 0.44 + rampRise * (1 - t), t * ramp.length]} c={MB.handrail} />)}
      </group>)}
      {Array.from(brewerkzName?.toUpperCase() ?? '', (letter, i) =>
        <SignBoard key={i} spec={{ en: letter, style: 'fascia', fg: MB.deckGlow, bg: MB.benchFrame }}
          p={[0, 2.64 - i * 0.257, 0.105]} w={0.32} h={0.258} depth={0.01} frame={null} />)}
    </group>
    <group position={[jypsy.x, 0, jypsy.z]} rotation-y={terraceYaw}>
      <Box s={[jypsyStep.depth, jypsyStep.rise, jypsyStep.width]}
        p={[jypsyStep.x + jypsyStep.depth / 2, jypsyStep.rise / 2, jypsyStep.z]} c={MB.treadLight} />
      <Box s={[jypsy.width, 0.32, jypsy.length]} p={[0, 0.16, -jypsy.length / 2]} c={MB.timber} />
      <Box s={[jypsy.width, 0.11, jypsy.length]} p={[0, 3.18, -jypsy.length / 2]} c={MB.slabA} />
      {jypsyPosts.map(({ x, z }) =>
        <Box key={x + '/' + z} s={[0.095, 3.16, 0.095]} p={[x, 1.58, z]} c={MB.slabA} />)}
      <Box s={[0.66, 0.38, 16.1]} p={[3, 0.51, -11.08]} c={MB.treadDark} />
      {Array.from({ length: 21 }, (_, i) => <Bush key={i} p={[3, 0.82, -3.5 - 0.75 * i]} s={0.52} seed={236 + i} />)}
      {jypsyTables.map(z => <group key={z}>
        <Cyl rt={0.145} h={0.07} p={[1.65, 2.25, z]} c={MB.deckGlow} />
        <Cyl rt={0.2} rb={0.41} h={0.48} p={[1.65, 2.72, z]} c={MB.timber} />
        <Cyl rt={0.41} rb={0.24} h={0.22} p={[1.65, 2.37, z]} c={MB.deckGold} />
        <Box s={[1.32, 0.1, 0.8]} p={[1.1, 1.03, z]} c={MB.timber} />
        <Box s={[0.18, 0.68, 0.24]} p={[1.1, 0.66, z]} c={MB.benchFrame} />
      </group>)}
    </group>
  </>
}
