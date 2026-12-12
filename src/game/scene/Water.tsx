'use client'

import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, UniformsLib, UniformsUtils } from 'three'
import { lights } from '../materials'
import { SUN_DIR } from './Lighting'
import { daylight } from './time'

export const waterRipples = `
vec2 waterRipples(vec2 p, float t, float a, float b){
  // Cross the long waves with shorter ripples, fading their slopes below pixel resolution.
  vec2 phase = vec2(dot(p, vec2(6.8, 3.1)), dot(p, vec2(-2.9, 8.4)));
  phase += 2.8 * vec2(b,a) + vec2(t,-t);
  vec2 resolved = 1. - smoothstep(vec2(.6), vec2(2.4), fwidth(phase));
  return .008 * vec2(a,b) + .025 * resolved * sin(phase);
}
`

/** Optional local landmarks are compiled into the shader only for the water that faces them. */
export function WaterMaterial({ tint, declarations = '', skySlopes, landmarks = '', fog = true }: {
  tint: string
  declarations?: string
  skySlopes?: string
  landmarks?: string
  fog?: boolean
}) {
  const seen = useRef(-1)
  const uniforms = useMemo(() => ({
    ...UniformsUtils.clone(UniformsLib.fog),
    tint: { value: new Color(tint) },
    sky: { value: new Color() },
    horizon: { value: new Color() },
    keyLight: { value: new Color() },
    night: { value: 0 },
    lamps: lights,
    sunDir: { value: SUN_DIR },
    time: { value: 0 },
  }), [tint])
  const parameters = useMemo(() => ({ uniforms }), [uniforms])
  useFrame(({ clock }) => {
    uniforms.time.value = clock.elapsedTime
    if (seen.current === daylight.v) return
    seen.current = daylight.v
    const l = daylight.look
    uniforms.sky.value.set(l.skyTop)
    uniforms.horizon.value.set(l.horizon)
    uniforms.keyLight.value.set(l.sun).multiplyScalar(l.sunI * (1 - 0.77 * l.night))
    uniforms.night.value = l.night
  })
  return <shaderMaterial args={[parameters]} fog={fog} vertexShader={`
    varying vec3 point;
    #include <fog_pars_vertex>
    void main(){
      point = (modelMatrix * vec4(position, 1.)).xyz;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`} fragmentShader={`
    varying vec3 point;
    uniform vec3 tint, sky, horizon, keyLight, sunDir;
    uniform float time, night, lamps;
    #include <fog_pars_fragment>
    ${declarations}
    void main(){
      vec2 p = point.xz;
      vec3 ray = normalize(point - cameraPosition);
      float fade = 1. - smoothstep(70., 320., distance(point, cameraPosition));
      float t = time * .52;
      float a = sin(dot(p, vec2(1.07,.48)) + t + 1.4*sin(p.y*.41-t*.32));
      float b = sin(dot(p, vec2(2.7,.61)) - 1.4*t + 1.5*sin(p.y*.37+p.x*.12+t*.3));
      vec3 normal = normalize(vec3(a*.09*fade, 1., b*.13*fade));
      vec3 reflected = reflect(ray, normal);
      ${skySlopes ? `
      vec2 slope = ${skySlopes};
      vec3 skyNormal = normalize(vec3(slope.x, 1., slope.y));
      float skyHeight = reflect(ray, skyNormal).y;` : `
      vec3 skyNormal = normal;
      float skyHeight = reflected.y;`}
      vec3 skyColor = mix(horizon, sky, smoothstep(0., .42, skyHeight));
      float fresnel = pow(1.-clamp(dot(-ray,skyNormal),0.,1.), 4.);
      vec3 col = mix(tint * mix(1., .13, night), skyColor, .16 + .56*fresnel);
      col += keyLight * pow(max(dot(reflected,sunDir),0.), 72.) * .9;
      ${landmarks}
      gl_FragColor = vec4(col, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`} />
}
