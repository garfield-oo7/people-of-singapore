import { ECP } from './palette'
import { cyl } from '../../geometry'
import { lampMat } from '../../materials'
import { Box, Cyl } from '../../world/kit'
import { SignBoard } from '../kit'
import type { SgSign } from '../textures'
import { siglapFingerpost, siglapLamp } from './siglap'

const brown = ECP.fingerpost
const pole = ECP.lampPole
const white = ECP.rulesBoard
const noCamping: SgSign = { en: 'NO CAMPING', bg: white, fg: pole, style: 'fascia' }
const noCampingLeft: SgSign = { ...noCamping, sub: '←' }

export function SiglapFurniture() {
  return <>
    <group position={[siglapFingerpost.x, 0.06, siglapFingerpost.z]} rotation-y={-0.17}>
      <Cyl rt={siglapFingerpost.radius} h={siglapFingerpost.height} p={[0, siglapFingerpost.height / 2, 0]} c={brown} />
      <SignBoard spec={{ en: '← To Gardens By The Bay East', bg: brown, fg: white, style: 'fascia' }}
        w={1.35} h={0.16} p={[-0.735, 1.94, 0]} frame={null} depth={0.035} />
      <SignBoard spec={{ en: 'To Bedok Park Connector →', bg: brown, fg: white, style: 'fascia' }}
        w={1.35} h={0.16} p={[0.735, 1.94, 0]} frame={null} depth={0.035} />
      <Box s={[2.82, 0.175, 0.036]} p={[0, 1.94, 0]} c={brown} />
    </group>
    <group position={[siglapLamp.x, 0.06, siglapLamp.z]}>
      <Cyl rt={0.049} rb={siglapLamp.radius} h={siglapLamp.height} p={[0, siglapLamp.height / 2, 0]} c={pole} />
      <mesh geometry={cyl(0.31, 0.095, 0.25, 16)} material={lampMat()} position={[0, 5.10, 0]} />
      <Cyl rt={0.29} rb={0.31} h={0.055} seg={16} p={[0, 5.25, 0]} c={ECP.lampTrim} />
      {[3.75, 3.09].map((y, i) => (
        <group key={y} position={[0, y, -0.076]} rotation-y={Math.PI}>
          <Box s={[0.52, 0.57, 0.037]} c={white} />
          <mesh position={[0, 0.124, 0.026]}>
            <ringGeometry args={[0.108, 0.123, 24]} />
            <meshBasicMaterial color={ECP.rulesRing} />
          </mesh>
          <mesh position={[0, 0.12, 0.027]} rotation-z={-Math.PI / 4}>
            <planeGeometry args={[0.23, 0.02]} />
            <meshBasicMaterial color={ECP.rulesRing} />
          </mesh>
          <mesh position={[0, 0.12, 0.025]}>
            <circleGeometry args={[0.089, 3, Math.PI / 2]} />
            <meshBasicMaterial color={ECP.lampPole} />
          </mesh>
          <SignBoard spec={i === 0 ? noCampingLeft : noCamping}
            w={0.44} h={0.18} p={[0, -0.155, 0.021]} frame={null} depth={0} />
        </group>
      ))}
    </group>
  </>
}
