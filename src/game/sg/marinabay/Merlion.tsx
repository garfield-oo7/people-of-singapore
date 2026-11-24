'use client'

import { MB } from './palette'
import * as T from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { C } from '@/lib/palette'
import { lights } from '../../materials'
import { FOUNTAIN } from './layout'
import { Sculpture, type V } from './sculpt'

const stone = MB.stone,
  pearl = C.WALL_WHITE,
  shadow = MB.shadow,
  recess = MB.recess
const aqua = MB.aqua,
  foam = MB.foam
const TAU = Math.PI * 2

// A swept lock of carved stone. Broad at the root, with a pointed lip and a softer
// ridge down its length. The same section forms the curls on the wave pedestal.
function lock(s: Sculpture, pts: V[], width: number, depth: number, color: string) {
  const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)))
  const n = 14,
    sides = 8,
    pos: number[] = [],
    idx: number[] = []
  for (let j = 0; j <= n; j++) {
    const u = j / n,
      p = curve.getPoint(u),
      tangent = curve.getTangent(u)
    const normal = new T.Vector3(-tangent.y, tangent.x, 0).normalize()
    const cross = new T.Vector3().crossVectors(tangent, normal).normalize()
    const r = Math.max(0.015, Math.sin(Math.PI * Math.pow(u, 0.8)) ** 0.78)
    for (let k = 0; k < sides; k++) {
      const a = (k * TAU) / sides
      const v = p
        .clone()
        .addScaledVector(normal, r * width * Math.cos(a))
        .addScaledVector(cross, r * depth * Math.sin(a))
      pos.push(v.x, v.y, v.z)
      if (j < n) {
        const i = j * sides + k,
          b = j * sides + ((k + 1) % sides)
        idx.push(i, b, i + sides, b, b + sides, i + sides)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  s.add(g, color)
}

function carveMerlion() {
  const s = new Sculpture()
  s.loft(
    [
      [0, 0, 2.62, 2.12],
      [0.16, 0, 2.74, 2.18],
      [0.33, 0, 2.7, 2.15],
      [0.43, 0, 2.55, 2.02],
    ],
    MB.foot,
  )
  s.oval([0, 0.54, 0], [2.6, 0.64, 2], aqua)
  // Each crest curls back over a hollow, like the tiled breakers under the real figure.
  const wave = new T.Shape()
  wave.moveTo(-1.05, 0)
  wave.bezierCurveTo(-0.52, 0.18, -0.37, 1.17, 0.31, 1.32)
  wave.bezierCurveTo(0.79, 1.44, 1.08, 1.14, 0.85, 0.94)
  wave.bezierCurveTo(0.72, 1.15, 0.39, 1.07, 0.43, 0.78)
  wave.bezierCurveTo(0.46, 0.48, 0.83, 0.35, 1.15, 0.28)
  wave.lineTo(1.14, 0)
  wave.closePath()
  const breaker = new T.ExtrudeGeometry(wave, {
    depth: 0.27,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.09,
    bevelThickness: 0.09,
    curveSegments: 9,
  })
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const x = -1.5 + i * 1.41,
        z = side * (1.29 - 0.1 * x * x)
      s.add(breaker, i % 2 ? MB.breakerLight : MB.breakerDark, [x, 0.48, z], [0.9, 0.75 + 0.18 * i, 1], [0, -side * x * 0.2, 0])
      lock(
        s,
        [
          [x - 0.51, 0.79, z + side * 0.25],
          [x - 0.22, 1.23, z + side * 0.2],
          [x + 0.23, 1.48 + 0.13 * i, z + side * 0.2],
          [x + 0.57, 1.4 + 0.13 * i, z + side * 0.13],
        ],
        0.11,
        0.12,
        foam,
      )
    }
  // Lean the fish forward into the neck. The overlapping scales follow each ring.
  const rows = [
    [0.76, -0.52, 1.35, 1.01],
    [1.2, -0.67, 1.42, 1.04],
    [2, -0.72, 1.21, 0.98],
    [3, -0.56, 1.04, 0.86],
    [4, -0.25, 1.06, 0.9],
    [5, 0.05, 1.25, 1.03],
    [5.7, 0.1, 1.28, 1.1],
  ]
  s.loft(rows, stone)
  for (let row = 0; row < 8; row++) {
    const y = 1.29 + row * 0.47
    const j = rows.findIndex((v) => v[0] > y)
    const a = rows[j - 1],
      b = rows[j],
      t = (y - a[0]) / (b[0] - a[0])
    const at = (k: number) => a[k] + (b[k] - a[k]) * t
    for (let k = 0; k < 12; k++) {
      const th = ((k + 0.5 * (row % 2)) * TAU) / 12
      // A shield-shaped overlapping plate with a rounded lip. Its lower edge
      // slightly overhangs the row below, catching a shadow along the scallop.
      const verts: number[] = [],
        indices: number[] = []
      for (let v = 0; v <= 3; v++)
        for (let k = 0; k <= 6; k++) {
          const f = k / 3 - 1,
            u = v / 3,
            angle = th + f * 0.3
          const shoulder = Math.cos((f * Math.PI) / 2),
            relief = (0.025 + 0.14 * shoulder) * Math.sin(0.84 * Math.PI * u)
          verts.push(
            at(1) + (at(2) + relief) * Math.cos(angle),
            y + 0.34 - u * (0.33 + shoulder * 0.32),
            (at(3) + relief) * Math.sin(angle),
          )
          if (k < 6 && v < 3) {
            const n = v * 7 + k
            indices.push(n, n + 1, n + 7, n + 1, n + 8, n + 7)
          }
        }
      const plate = new T.BufferGeometry()
      plate.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
      plate.setIndex(indices)
      plate.computeVertexNormals()
      s.add(plate, row % 3 === 0 ? MB.scale : stone)
    }
  }
  for (const side of [-1, 1]) {
    lock(
      s,
      [
        [-0.75, 2.07, side * 0.65],
        [-1.48, 2.02, side * 0.93],
        [-2.1, 2.49, side * 0.81],
        [-2.46, 2.93, side * 0.72],
      ],
      0.38,
      0.18,
      pearl,
    )
  }
  s.loft(
    [
      [4.3, -0.25, 0.86, 0.76],
      [5.15, -0.15, 1.35, 1.02],
      [6.23, -0.15, 1.58, 1.23],
      [7.22, -0.08, 1.56, 1.28],
      [7.93, 0.1, 1.22, 1.02],
      [8.14, 0.09, 0.72, 0.64],
      [8.19, 0.1, 0.03, 0.03],
    ],
    stone,
  )
  // Cascading, swept-back mane on both cheeks and raised flutes across the nape.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const y = 7.75 - i * 0.51,
        x = 0.5 - i * 0.04,
        z = side * (0.72 + i * 0.045)
      lock(
        s,
        [
          [x, y, z],
          [x - 0.55, y + 0.12, side * 1.25],
          [x - 1.34, y - 0.1, side * 1.29],
          [x - 1.9, y - 0.51, side * 0.92],
          [x - 2.02, y - 0.92, side * 0.69],
          [x - 2.22 + 0.09 * i, y - 0.9 - 0.15 * i, side * 0.47],
        ],
        0.33,
        0.33,
        i % 2 ? stone : pearl,
      )
    }
    s.oval([0.28, 8.03, side * 1.02], [0.42, 0.47, 0.33], pearl, [-side * 0.32, 0, 0.22])
    s.oval([0.36, 8.08, side * 1.24], [0.24, 0.28, 0.12], shadow, [-side * 0.32, 0, 0.22])
    s.oval([0.67, 7.05, side * 0.82], [0.77, 0.58, 0.42], stone)
    s.oval([1.04, 7.16, side * 1.12], [0.3, 0.14, 0.065], recess, [0, side * 0.3, 0.15])
    s.oval([1.13, 7.16, side * 1.155], [0.105, 0.09, 0.06], MB.eye)
    lock(
      s,
      [
        [0.47, 7.48, side * 1.03],
        [0.84, 7.49, side * 1.2],
        [1.19, 7.35, side * 1.18],
        [1.38, 7.3, side * 0.96],
      ],
      0.16,
      0.15,
      pearl,
    )
    lock(
      s,
      [
        [1.5, 6.67, side * 0.72],
        [1.07, 6.58, side * 0.99],
        [0.62, 6.23, side * 1.25],
        [0.15, 5.6, side * 1.28],
        [-0.32, 5.32, side * 1.03],
      ],
      0.27,
      0.21,
      pearl,
    )
  }
  for (let i = -2; i <= 2; i++) {
    const z = i * 0.32
    lock(
      s,
      [
        [0.68, 7.81, z],
        [-0.06, 8.15, z],
        [-1.05, 7.95, z],
        [-1.72, 7.12, z],
        [-1.9, 6.79, z],
      ],
      0.23,
      0.23,
      pearl,
    )
  }
  s.oval([1.27, 6.92, 0], [0.83, 0.63, 0.86], stone)
  s.oval([1.71, 6.83, 0], [0.62, 0.34, 0.75], shadow)
  s.oval([2.01, 6.98, 0], [0.37, 0.24, 0.6], MB.muzzle)
  s.oval([1.47, 6.32, 0], [0.72, 0.34, 0.77], recess, [0, 0, -0.12])
  s.oval([1.4, 6.1, 0], [0.84, 0.32, 0.76], pearl, [0, 0, -0.16])
  for (const side of [-1, 1]) {
    s.oval([1.79, 6.66, side * 0.41], [0.47, 0.31, 0.48], pearl)
    for (const [x, y] of [
      [1.63, 6.67],
      [1.83, 6.73],
      [1.98, 6.64],
    ])
      s.oval([x, y, side * 0.84], [0.048, 0.045, 0.04], MB.whisker)
    lock(
      s,
      [
        [0.86, 6.02, side * 0.83],
        [0.8, 5.7, side * 0.92],
        [0.61, 5.46, side * 0.98],
        [0.48, 5.3, side * 0.9],
      ],
      0.17,
      0.15,
      pearl,
    )
    s.rod([1.97, 6.5, side * 0.53], [1.98, 6.23, side * 0.52], 0.1, stone, 0.028)
    s.oval([2.28, 6.97, side * 0.38], [0.082, 0.085, 0.1], recess)
  }
  return s.finish()
}

const throwPoint = (t: number) => new T.Vector3(2.02 + 13.5 * t, 6.36 + 1.9 * t - 11.04 * t * t, 0)
export function Merlion() {
  const sculpture = useMemo(carveMerlion, [])
  const stream = useMemo(
    () => new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 21 }, (_, i) => throwPoint(i / 20))), 42, 0.17, 9, false),
    [],
  )
  const spray = useRef<T.InstancedMesh>(null!)
  const uplight = useRef<T.PointLight>(null!)
  const dummy = useMemo(() => new T.Object3D(), [])
  useFrame(({ clock }) => {
    uplight.current.intensity = lights.value * 96
    for (let i = 0; i < 55; i++) {
      const t = (clock.elapsedTime * 0.62 + i / 55) % 1
      dummy.position.copy(throwPoint(t))
      dummy.position.y += Math.cos(i * 2.4) * t * 0.28
      dummy.position.z += Math.sin(i * 2.4) * t * 0.36
      dummy.scale.set(0.038 + t * 0.065, 0.029 + t * 0.07, 0.041 + t * 0.025)
      dummy.updateMatrix()
      spray.current.setMatrixAt(i, dummy.matrix)
    }
    spray.current.instanceMatrix.needsUpdate = true
  })
  return (
    <group position={[FOUNTAIN[0], 0.48, FOUNTAIN[1]]} rotation={[0, 0.56, 0]}>
      <pointLight ref={uplight} position={[3.7, 1, -3.6]} color={MB.flood} distance={17} intensity={0} />
      <mesh geometry={sculpture} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.82} />
      </mesh>
      <mesh geometry={stream}>
        <meshStandardMaterial color={MB.spray} transparent opacity={0.83} emissive={MB.sprayGlow} roughness={0.25} />
      </mesh>
      <instancedMesh ref={spray} args={[undefined, undefined, 55]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={MB.whitewater} />
      </instancedMesh>
    </group>
  )
}
