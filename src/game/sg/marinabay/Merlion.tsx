'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as T from 'three'
import { C } from '@/lib/palette'
import { lights } from '../../materials'
import { useGame } from '../../store'
import { JET_LENGTH } from './layout'
import type { V } from './sculpt'

function makeJet() {
  const position: number[] = [],
    uv: number[] = [],
    index: number[] = []
  const tint: number[] = []
  const segments = 33,
    sides = 8
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const radius = 0.069 + 0.023 * t + 0.108 * t * t
    const slope = (1.65 - 2 * 11.03 * t) / JET_LENGTH
    const dy = 1 / Math.hypot(1, slope)
    for (let j = 0; j <= sides; j++) {
      const angle = (2 * Math.PI * j) / sides
      const r = radius * (1 + 0.11 * Math.sin(19 * t + 3 * angle))
      const height = r * Math.cos(angle) * dy
      position.push(
        1.46 + JET_LENGTH * t - height * slope,
        6.615 + 1.65 * t - 11.03 * t * t + height,
        r * Math.sin(angle),
      )
      const fade = T.MathUtils.smoothstep(t, 0.75, 1)
      tint.push(1, 1, 1, 1 - fade)
      uv.push(t, j / sides)
      if (i < segments && j < sides) {
        const a = i * (sides + 1) + j,
          b = a + sides + 1
        index.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 4))
  g.setIndex(index)
  return g
}

function WaterJet() {
  const geometry = useMemo(makeJet, [])
  const texture = useMemo(() => {
    const width = 128,
      height = 32,
      data = new Uint8Array(width * height * 4)
    let seed = 17
    for (let i = 0; i < width * height; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const f = seed / 0x100000000
      data.set([187 + f * 56, 214 + f * 32, 219 + f * 27, 102 + f * 152], i * 4)
    }
    const map = new T.DataTexture(data, width, height)
    map.colorSpace = T.SRGBColorSpace
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.repeat.set(3, 1)
    map.minFilter = map.magFilter = T.LinearFilter
    map.needsUpdate = true
    return map
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      texture.dispose()
    },
    [geometry, texture],
  )
  useFrame(({ clock }) => {
    texture.offset.x = -((clock.elapsedTime * 1.5) % 1)
  })
  return (
    <mesh name="Merlion water jet" geometry={geometry}>
      <meshBasicMaterial map={texture} vertexColors transparent depthWrite={false} />
    </mesh>
  )
}

function Floodlight() {
  const light = useRef<T.PointLight>(null!)
  useFrame(() => {
    light.current.intensity = lights.value * 45
  })
  return <pointLight ref={light} position={[3.7, 1, -3.6]} color={C.SUN} distance={17} intensity={0} />
}

type Props = { position: V; facing: number; scale?: number; spout?: boolean; cub?: boolean }

export const statueFile = '/models/merlion.glb'
export const cubFile = '/models/merlion-cub.glb'

export function Merlion({ position, facing, scale = 1, spout = true, cub = false }: Props) {
  const { scene } = useGLTF(cub ? cubFile : statueFile, false, true)
  const sculpture = scene.getObjectByProperty('isMesh', true)
  if (!(sculpture instanceof T.Mesh)) throw new Error('Merlion model has no sculpture mesh')
  const material = useMemo(() => {
    scene.updateMatrixWorld(true)
    // The glTF node maps quantized vertices back to metres for both the mesh and its night lighting.
    const m = sculpture.matrixWorld.elements
    const heightInMetres = new T.Vector4(m[1], m[5], m[9], m[13])
    const mat = sculpture.material.clone() as T.MeshStandardMaterial
    mat.onBeforeCompile = shader => {
      shader.uniforms.uNight = lights
      shader.uniforms.uHeightInMetres = { value: heightInMetres }
      shader.vertexShader = 'uniform vec4 uHeightInMetres; varying float vHeight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvHeight = dot(uHeightInMetres, vec4(position, 1.0));',
      )
      shader.fragmentShader = 'uniform float uNight; varying float vHeight;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uNight * ' +
          (cub ? 'smoothstep(0.19, 0.34, vHeight)' : 'mix(0.14, 2.6, smoothstep(1.0, 5.4, vHeight))') +
          ' * mix(0.32, 0.13, smoothstep(0., 8.6, vHeight)) * diffuseColor.rgb * vec3(1., 0.77, 0.54);',
      )
    }
    mat.customProgramCacheKey = () => cub ? 'cub-uplight' : 'statue-uplight'
    return mat
  }, [scene, sculpture, cub])
  useEffect(() => () => material.dispose(), [material])
  return (
    <group position={position} rotation={[0, facing, 0]} scale={scale}>
      <mesh
        name={cub ? 'Merlion cub' : 'Merlion statue'}
        geometry={sculpture.geometry}
        material={material}
        matrix={sculpture.matrixWorld}
        matrixAutoUpdate={false}
        castShadow={!cub}
        receiveShadow
      />
      {!cub && <Floodlight />}
      {spout && <WaterJet />}
    </group>
  )
}

if (typeof window !== 'undefined') {
  const preload = () => {
    useGLTF.preload(statueFile, false, true)
    useGLTF.preload(cubFile, false, true)
  }
  if (useGame.getState().district === 'marinabay') preload()
  useGame.subscribe((state, previous) => {
    const district = state.travel?.to ?? state.district
    if (district === 'marinabay' && district !== (previous.travel?.to ?? previous.district)) preload()
  })
}
