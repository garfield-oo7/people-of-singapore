'use client'

import * as T from 'three'
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Geo, cap } from '../build'
import { lights } from '../../materials'
import { JET_IMPACT, WATER, waterY } from './layout'

/** One triangulated water surface. The reflected tower silhouettes are evaluated in
 * the water shader by intersecting the view ray with three virtual, inverted facades. */
export function Bay() {
  const geo = useMemo(() => {
    const g = new Geo()
    for (const ring of WATER) cap(g, ring, waterY)
    return g.build(false)
  }, [])
  const material = useMemo(
    () =>
      new T.ShaderMaterial({
        uniforms: { time: { value: 0 }, night: { value: 0 } },
        vertexShader: `
      varying vec3 point;
      void main(){ point=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `
      varying vec3 point;
      uniform float time,night;
      float reflection(vec3 ray, vec2 tower, float wobble){
        if(ray.x<0.025)return 0.0;
        float t=(tower.x-cameraPosition.x)/ray.x;
        vec3 hit=cameraPosition+t*ray;
        float h=-hit.y-4.6;
        float width=abs(hit.z-tower.y+wobble);
        return (1.0-smoothstep(19.0,41.0,width))*smoothstep(-1.0,9.0,h)*(1.0-smoothstep(180.0,215.0,h));
      }
      void main(){
        vec2 p=point.xz;
        vec3 ray=normalize(point-cameraPosition);
        float t=time*0.52;
        float distanceToEye=distance(point,cameraPosition);
        float a=sin(dot(p,vec2(1.07,0.48))+t+1.4*sin(p.y*0.41-t*0.32)+2.8*sin(dot(p,vec2(.11,.07))));
        float b=sin(dot(p,vec2(2.7,0.61))-1.4*t+1.5*sin(p.y*0.37+p.x*0.12+t*0.3));
        float farFade=1.0-smoothstep(70.0,320.0,distanceToEye);
        float glitter=smoothstep(0.55,0.95,(a+b)*0.5)*farFade;
        float fresnel=pow(1.0-clamp(-ray.y,0.0,1.0),5.0);
        vec3 day=mix(vec3(.065,.235,.23),vec3(.31,.52,.53),fresnel);
        day+=vec3(.035,.060,.059)*(a*.38+b*.19)*farFade+glitter*vec3(.069,.10,.084);
        float wobble=(a*7.0+b*9.0)+sin(t+p.x*.37)*4.0;
        float refl=reflection(ray,vec2(635.,455.),wobble)+reflection(ray,vec2(690.,350.),wobble)+reflection(ray,vec2(730.,255.),wobble);
        float ribbons=.19+.75*smoothstep(-0.4,0.8,0.55*a+.45*b);
        vec3 dark=mix(vec3(.015,.046,.057),vec3(.056,.11,.13),fresnel);
        dark+=glitter*vec3(.03,.06,.062)+min(refl,1.0)*ribbons*vec3(.70,.41,.16);
        vec3 col=mix(day-refl*vec3(.06,.07,.06),dark,night);
        // Broken rings on the water at the end of the fountain jet.
        float r=length((p-vec2(${JET_IMPACT[0]},${JET_IMPACT[1]}))*vec2(.95,1.0));
        float ring=(1.-smoothstep(.45,3.1,r))*smoothstep(.64,1.,sin(14.*r-5.*time));
        col+=vec3(.25,.32,.30)*ring;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
      }),
    [],
  )
  useFrame(({ clock }) => {
    material.uniforms.time.value = clock.elapsedTime
    material.uniforms.night.value = lights.value
  })
  return <mesh geometry={geo} material={material} />
}
