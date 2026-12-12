import { ECP } from './palette'
import { useEffect, useMemo } from 'react'
import { torus } from '../../geometry'
import { mat } from '../../materials'
import { Box, Cyl } from '../../world/kit'
import { cap, Geo, walls } from '../build'
import { basket, hut, hutPosts, hutRoof, pavilion, pavilionPosts, pavilionRoof, screenCentres } from './raintree'

export function GreenRoofPavilion() {
  const geometry = useMemo(() => {
    const geo = new Geo()
    cap(geo.color(ECP.pavilionFloor), pavilion, 0.083)
    cap(geo.color(ECP.pavilionSoffit), pavilion, 3.16, false)
    walls(geo.color(ECP.pavilionFascia), pavilion, 3.16, () => pavilionRoof)
    cap(geo.color(ECP.pavilionPlanting), pavilion, pavilionRoof)
    return geo.build()
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <>
    <mesh geometry={geometry} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.95} /></mesh>
    {screenCentres.map(([x, z]) => <group key={x} position={[x, 0.06, z]}>
      {Array.from({ length: 16 }, (_, i) => <Box key={i} s={[0.10, 3.1, 0.13]} p={[(i - 7.5) * 0.225, 1.55, 0]} c={ECP.pavilionScreen} />)}
    </group>)}
    {pavilionPosts.map(([x, z]) => <Box key={x} s={[0.28, 3.1, 0.28]} p={[x, 1.61, z]} c={ECP.pavilionPost} />)}
  </>
}

export function Hut20C() {
  const pyramidHeight = hutRoof.height - hutRoof.eave
  return <>
    <group position={[hut[0], 0.06, hut[1]]}>
      <Box s={[6.9, 0.06, 6.9]} p={[0, 0.03, 0]} c={ECP.hutSlab} />
      <Box s={[hutRoof.width, 0.14, hutRoof.width]} p={[0, hutRoof.eave - 0.13, 0]} c={ECP.hutEave} />
      <Cyl rt={0} rb={hutRoof.width / Math.SQRT2} h={pyramidHeight} seg={4}
        p={[0, hutRoof.eave - 0.06 + pyramidHeight / 2, 0]} r={[0, Math.PI / 4, 0]} c={ECP.hutRoof} />
    </group>
    {hutPosts.map(([x, z]) => <Cyl key={x + ',' + z} rt={0.14} h={2.94} p={[x, 1.59, z]} c={ECP.hutPost} />)}
  </>
}

export function BasketSwing() {
  return <group position={[basket.x, 0.06, basket.z]}>
    <Box s={[6.4, 0.028, 5.2]} p={[0, 0.014, 0]} c={ECP.basketPad} shadow={false} />
    {[-2, 0, 2].map(x => <group key={x} position={[x, 0, 0]}>
      {[-1.3, 1.3].map(z => <Cyl key={z} rt={0.86} h={0.005} seg={4} p={[0, 0.031, z]} c={ECP.basketPattern} shadow={false} />)}
    </group>)}
    <Box s={[4.5, 0.14, 0.14]} p={[0, 2.95, 0]} c={ECP.basketBeam} />
    {[-1, 1].map(side => <group key={side}>
      {[-1, 1].map(front => <Cyl key={front} rt={0.064} h={3.1} p={[2.15 * side, 1.54, 0.33 * front]}
        r={[-0.18 * front, 0, 0]} c={ECP.basketLeg} />)}
      {[-1, 1].map(front => <Cyl key={front + 3} rt={0.019} h={2.38} p={[0.44 * side, 1.75, front * 0.215]}
        r={[-0.18 * front, 0, 0]} c={ECP.basketRope} />)}
    </group>)}
    <mesh geometry={torus(0.61, 0.064)} material={mat(ECP.basketRim)} position={[0, 0.58, 0]} rotation-x={Math.PI / 2} castShadow />
    {[-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45].map(offset => {
      const width = 2 * Math.sqrt(0.61 ** 2 - offset ** 2)
      return <group key={offset}>
        <Box s={[width, 0.035, 0.035]} p={[0, basket.h + 0.03, offset]} c={ECP.basketSeat} />
        <Box s={[0.035, 0.035, width]} p={[offset, basket.h + 0.04, 0]} c={ECP.basketSeat} />
      </group>
    })}
  </group>
}
