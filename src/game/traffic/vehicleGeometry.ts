import {
  BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, MeshStandardMaterial,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { C } from '@/lib/palette'
import { chamferBox } from '../geometry'
import { VEHICLES, type VehicleKind } from './simulation'

export function vehicleGeometry(kind: VehicleKind) {
  const bus = kind === 'bus'
  const { width, length } = VEHICLES[kind]
  const pieces: BufferGeometry[] = []
  function add(geo: BufferGeometry, hex: string, x: number, y: number, z: number, lamp = 0) {
    geo.translate(x, y, z)
    const { r, g, b } = new Color(hex)
    const count = geo.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i)
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
    geo.setAttribute('lamp', new Float32BufferAttribute(new Float32Array(count).fill(lamp), 1))
    pieces.push(geo)
  }
  function box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, radius?: number, lamp?: number) {
    add(chamferBox(w, h, d, radius).clone(), color, x, y, z, lamp)
  }

  const paint = bus ? C.WALL_POWDER : kind === 'taxi' ? C.KERB_YELLOW : C.WALL_WHITE
  const glass = C.GRILLE
  const half = length / 2
  const tyre = bus ? 0.49 : 0.31
  const wheelWidth = bus ? 0.25 : 0.21
  box(width - 0.07, bus ? 0.42 : 0.22, length - 0.15, 0, tyre + 0.06, 0, C.KERB_BLACK)
  box(width - 0.09, bus ? 1.13 : 0.46, length - 0.07, 0, bus ? 1.15 : 0.65, 0, paint, 0.095)
  if (bus) {
    box(width - 0.13, 1.14, length - 0.32, 0, 2.29, 0, glass, 0.08)
    box(width - 0.09, 0.34, length - 0.14, 0, 3, 0, paint, 0.09)
    box(1.52, 0.13, 2.8, 0, 3.145, -1.95, C.WALL_WHITE)
    for (const side of [-1, 1]) {
      for (const z of [-3.6, -1.8, 0, 1.8, 3.6]) box(0.035, 1.1, 0.075, side * (width / 2 - 0.056), 2.26, z, paint)
    }
    box(0.065, 1.96, 1.05, -width / 2 + 0.026, 1.69, 3.4, glass)
    box(0.065, 1.96, 1.05, -width / 2 + 0.026, 1.69, -0.65, glass)
  } else {
    const cabin = chamferBox(1.58, 0.55, 2.24, 0.13).clone()
    const p = cabin.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) + 0.275) / 0.55
      p.setXYZ(i, p.getX(i) * (1 - 0.14 * t), p.getY(i), p.getZ(i) * (1 - 0.34 * t))
    }
    cabin.computeVertexNormals()
    add(cabin, glass, 0, 1.105, -0.19)
    box(1.31, 0.09, 1.4, 0, 1.435, -0.19, paint)
    if (kind === 'taxi') box(0.49, 0.19, 0.27, 0, 1.585, 0.08, C.WALL_WHITE, 0.025, 0.38)
  }

  for (const side of [-1, 1]) {
    for (const z of [half * 0.63, -half * 0.65]) {
      const wheel = new CylinderGeometry(tyre, tyre, wheelWidth, 10).rotateZ(Math.PI / 2)
      add(wheel, C.KERB_BLACK, side * (width - wheelWidth) / 2, tyre, z)
      const hub = new CylinderGeometry(tyre * 0.54, tyre * 0.54, 0.024, 8).rotateZ(Math.PI / 2)
      add(hub, C.STEEL, side * (width / 2 - 0.01), tyre, z)
    }
    const x = side * (width / 2 - 0.27)
    box(0.34, 0.15, 0.05, x, bus ? 1.07 : 0.67, half - 0.028, C.WALL_WHITE, 0.024, 0.85)
    box(0.28, 0.13, 0.05, x, bus ? 1.1 : 0.66, -half + 0.028, C.SIGN_RED, 0.024, 0.75)
  }
  const merged = mergeGeometries(pieces)
  for (const piece of pieces) piece.dispose()
  return merged
}

export function vehicleMaterial(night: { value: number }) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.trafficNight = night
    shader.vertexShader = 'attribute float lamp; attribute float lampEnabled; varying float trafficLamp;\n' +
      shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\ntrafficLamp = lamp * lampEnabled;')
    shader.fragmentShader = 'uniform float trafficNight; varying float trafficLamp;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * trafficNight * trafficLamp;')
  }
  return material
}
