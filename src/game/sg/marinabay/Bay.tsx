'use client'

import { useEffect, useMemo } from 'react'
import { Geo, cap } from '../build'
import { WaterMaterial } from '../../scene/Water'
import { JET_IMPACT, WATER, waterY } from './layout'
import { MB } from './palette'

const bayFunctions = `
vec2 baySkySlopes(vec2 p, float t, float a, float b){
  // Cross the long waves with shorter ripples, fading their slopes below pixel resolution.
  vec2 phase = vec2(dot(p, vec2(6.8, 3.1)), dot(p, vec2(-2.9, 8.4)));
  phase += 2.8 * vec2(b,a) + vec2(t,-t);
  vec2 resolved = 1. - smoothstep(vec2(.6), vec2(2.4), fwidth(phase));
  return .008 * vec2(a,b) + .025 * resolved * sin(phase);
}

float reflection(vec3 ray, vec2 tower, float wobble){
  if(ray.x<0.025)return 0.0;
  float t=(tower.x-cameraPosition.x)/ray.x;
  vec3 hit=cameraPosition+t*ray;
  float h=-hit.y-4.6;
  float width=abs(hit.z-tower.y+wobble);
  return (1.0-smoothstep(19.0,41.0,width))*smoothstep(-1.0,9.0,h)*(1.0-smoothstep(180.0,215.0,h));
}
`

const landmarks = `
float wobble=(a*7.0+b*9.0)+sin(t+p.x*.37)*4.0;
float refl=reflection(ray,vec2(635.,455.),wobble)+reflection(ray,vec2(690.,350.),wobble)+reflection(ray,vec2(730.,255.),wobble);
float ribbons=.19+.75*smoothstep(-0.4,0.8,0.55*a+.45*b);
col *= 1. - .25*min(refl,1.)*(1.-lamps);
col += min(refl,1.)*ribbons*vec3(.70,.41,.16)*lamps;
// Broken rings on the water at the end of the fountain jet.
float r=length((p-vec2(${JET_IMPACT[0]},${JET_IMPACT[1]}))*vec2(.95,1.0));
float ring=(1.-smoothstep(.45,3.1,r))*smoothstep(.64,1.,sin(14.*r-5.*time));
col+=vec3(.25,.32,.30)*ring;
`

/** One triangulated water surface. The reflected tower silhouettes are evaluated in
 * the water shader by intersecting the view ray with three virtual, inverted facades. */
export function Bay() {
  const geo = useMemo(() => {
    const g = new Geo()
    for (const ring of WATER) cap(g, ring, waterY)
    return g.build(false)
  }, [])
  useEffect(() => () => geo.dispose(), [geo])
  return <mesh geometry={geo}>
    <WaterMaterial tint={MB.water} declarations={bayFunctions} skySlopes="baySkySlopes(p, t, a, b) * fade" landmarks={landmarks} fog={false} />
  </mesh>
}
