import { ECP } from './palette'
import { useEffect, useMemo } from 'react'
import { DoubleSide, Euler, Quaternion, Vector3 } from 'three'
import { Box, Cyl, type V3 } from '../../world/kit'
import { Geo } from '../build'
import { sailPoles, slideProfile, slides, swingPoles, tower } from './playgroundLayout'

const red = ECP.playFrame, ivory = ECP.playSail, rope = ECP.playRope, silver = ECP.playSteel

function Rail({ a, b, radius = 0.045, color = rope }: { a: V3; b: V3; radius?: number; color?: string }) {
  const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const h = dir.length()
  const rot = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()))
  return <Cyl rt={radius} h={h} seg={5} p={[(a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2]}
    r={[rot.x, rot.y, rot.z]} c={color} />
}

function SlidesAndSails() {
  const geometry = useMemo(() => {
    const g = new Geo()
    for (const { dx, dz, width, height, run } of slides) {
      const profile = slideProfile(height, run)
      for (let i = 1; i < profile.length; i++) {
        const point = (j: number, side: number, rise: number): V3 => {
          const [t, y] = profile[j]
          return [dx*t + dz*side*width/2, y + rise, dz*t - dx*side*width/2]
        }
        g.color(silver).quad(point(i-1,-1,0), point(i-1,1,0), point(i,1,0), point(i,-1,0), [0,1,0])
        for (const side of [-1,1]) g.color(ECP.playSlideEdge).quad(point(i-1,side,0), point(i,side,0), point(i,side,0.38), point(i-1,side,0.38))
      }
    }
    // Marine Cove's lighthouse has pale deck bands and dark netting. Keep
    // openings at the three slide mouths and the west rope bridge.
    for (const y of [2, 3.6, 5.2, 6.9]) {
      for (const sign of [-1, 1]) {
        for (const axis of ['x', 'z']) {
          const at = (u: number, dy: number, r = 2.19): V3 =>
            axis === 'x' ? [sign*r, y+dy, u] : [u, y+dy, sign*r]
          g.color(ivory).quad(at(-2.16, -0.12), at(2.16, -0.12), at(2.16, 0.15), at(-2.16, 0.15))
          const exit = slides.find(s => (axis === 'x' ? s.dx : s.dz) === sign && Math.abs(s.height - y) < 0.1)
          const gap = exit ? exit.width / 2 : axis === 'x' && sign < 0 && y === 2 ? 0.74 : 0
          const top = y > 6 ? 0.82 : 1.24
          for (const side of [-1, 1]) {
            for (let i = 1; i <= 5; i++) {
              const h = top * i / 5
              g.color(rope).quad(at(side*gap,h), at(side*2,h), at(side*2,h+0.035), at(side*gap,h+0.035))
            }
            for (let u = 0.12; u < 2; u += 0.24) {
              if (u < gap) continue
              g.quad(at(side*u,0.14), at(side*(u+0.035),0.14), at(side*(u+0.035),top), at(side*u,top))
            }
          }
        }
      }
    }
    for (const [i, [x,z]] of sailPoles.entries()) {
      const [nx,nz] = sailPoles[(i+1) % sailPoles.length]
      if (i < 2) g.color(ivory).tri([x,4.95,z], [nx,4.4,nz], [i ? 2 : -2,5.6,2], [0,1,0])
    }
    return g.build()
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} /></mesh>
}

export function Playground() {
  return <group position={[tower.x, 0.08, tower.z]}>
    <Box s={[3.95,2,3.95]} p={[0,1,0]} c={ECP.playTowerBase} />
    {[-2,2].flatMap(x => [-2,2].map(z => <Box key={x+','+z} s={[0.23,7.85,0.23]} p={[x,3.92,z]} c={red} />))}
    {[2,3.6,5.2,6.9].map(y => <group key={y}>
      <Box s={[4.35,0.17,4.35]} p={[0,y,0]} c={red} />
      {[-2,2].flatMap(side => [-1.65,1.65].map(t => <group key={side+','+t}>
        <Box s={[0.56,0.72,0.11]} p={[t,y+0.53,side]} c={ivory} />
        <Box s={[0.11,0.72,0.56]} p={[side,y+0.53,t]} c={ivory} />
      </group>))}
    </group>)}
    <Box s={[5.6,0.24,5.6]} p={[0,7.88,0]} c={red} />
    <SlidesAndSails />
    {sailPoles.map(([x,z]) => <Cyl key={x} rt={0.12} h={5} p={[x,2.5,z]} c={red} />)}
    <Box s={[2.2,2.65,2.2]} p={[-12,1.325,0]} c={ECP.playBridgeBase} />
    <Cyl rt={0.08} rb={1.65} h={1.25} seg={4} p={[-12,4.55,0]} c={red} />
    {[-1,1].flatMap(x=>[-1,1].map(z=><Rail key={x+','+z} a={[-12+x,2.65,z]} b={[-12+x,4.05,z]} color={red} />))}
    {Array.from({ length: 10 }, (_, i) => {
      const x = -11 + i*0.9
      const y = 2.9 - 0.42*Math.sin(Math.PI*i/10)
      const end = 2.9 - 0.42*Math.sin(Math.PI*(i+1)/10)
      return <group key={i}>
        <Box s={[0.89,0.09,1.35]} p={[x+0.45,(y+end)/2,0]} c={ECP.playDeck} />
        {[-0.7,0.7].map(z => <group key={z}>
          <Rail a={[x,y+1.3,z]} b={[x+0.9,end+1.3,z]} />
          <Rail a={[x,y,z]} b={[x+0.9,end+1.3,z]} />
          <Rail a={[x,y+1.3,z]} b={[x+0.9,end,z]} />
        </group>)}
      </group>
    })}
    {swingPoles.map(([x,z]) => <Rail key={x+','+z} a={[x,0,z]} b={[x,3,16]} radius={0.11} color={red} />)}
    <Rail a={[-8,3,16]} b={[-2,3,16]} radius={0.12} color={red} />
    {[-6.5,-3.5].map(x=><group key={x}>
      <Box s={[0.85,0.15,0.42]} p={[x,0.55,16]} c={ECP.playSeat} />
      {[-0.37,0.37].map(d=><Rail key={d} a={[x+d,0.59,16]} b={[x+d,2.96,16]} radius={0.025} />)}
    </group>)}
  </group>
}
