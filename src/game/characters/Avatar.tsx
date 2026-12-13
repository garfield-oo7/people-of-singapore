'use client'

import * as THREE from 'three'
import { Suspense, use, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useAnimations, useGLTF } from '@react-three/drei'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useGame } from '../store'
import { useGuestPlayer } from '../guestPlayer'
import { isTouch } from '../device'
import { ALL_FILES, CLIPS, getCharacter, type CharacterDef, type Rig } from './roster'
import { lights } from '../materials'
import { findLegs, seatLegs } from '../sit/pose'
import { residentModelFiles, useDirectory } from '../people/directory'
import { profileRowLook } from '../people/profiles'
import { modelUrl } from './modelUrl'
import { ModelBoundary } from './ModelBoundary'
import {
  avatarModelFiles, CLOTHING_COLORS, HAIR_COLORS, lookFromCharacter, lookKey, PART_PAINT, PART_SLOTS,
  partFile, SKIN_COLORS, type Look, type PartId, type TailoredLook,
} from './look'

export type AvatarState = {
  mode: 'idle' | 'walk' | 'run'
  speed: number
  /** Set to ask for one wave (when idle); the avatar clears it. A wave already under way isn't restarted. */
  wave: boolean
  /** Sitting down: 0 standing, 1 seated. */
  sit?: number
  /** The seat's height above their feet, m (while sit > 0). */
  seat?: number
  castShadow?: boolean
  audible?: boolean
}

const HEIGHT = 1.75
/** Seconds to blend between clips. */
const FADE = 0.22

// Heroic proportion push (design.md §4.1): bigger head, hands and feet.
// The modular rig's clips only animate rotation/translation, so bone scale sticks.
const PROPORTIONS: Record<string, number> = {
  Chest: 1.05,
  Head: 1.16,
  // (GLTFLoader strips '.' from node names: Foot.L → FootL)
  WristL: 1.25,
  WristR: 1.25,
  FootL: 1.12,
  FootR: 1.12,
}

// Natural ground speed of each rig's clips (m/s), for foot-sync time scaling.
const STRIDE: Record<Rig, { walk: number; run: number }> = {
  modular: { walk: 1.7, run: 5.2 },
  robot: { walk: 2.6, run: 6.2 },
}

/** Clear glass with a bright fresnel rim — reads as "invisible" without vanishing. */
function glassMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    color: '#DCEBFA',
    roughness: 0.06,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.12,
  })
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      {
        float fres = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.4);
        gl_FragColor.rgb += vec3(0.78, 0.9, 1.0) * fres * 0.95;
        gl_FragColor.a = clamp(diffuseColor.a + fres * 0.8, 0.0, 1.0);
      }`,
    )
  }
  m.customProgramCacheKey = () => 'invisible-glass'
  return m
}

/** Modular characters already have baked creases. The robot also carries morph targets. */
function prepareRobot(scene: THREE.Object3D) {
  if (scene.userData.prepared) return
  scene.userData.prepared = true
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isMesh) return
    m.geometry = toCreasedNormals(m.geometry, (55 * Math.PI) / 180)
  })
}

/**
 * Cull bounds for a placed character: a sphere around the whole body (feet to head,
 * arms out), stored in each mesh's local space so it travels with the character.
 * Lets off-screen people skip both the view and the sun's shadow pass.
 */
function setCullBounds(root: THREE.Object3D, feet: THREE.Vector3, radius: number) {
  const center = feet.clone()
  center.y += HEIGHT / 2
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const inv = m.matrixWorld.clone().invert()
    m.boundingSphere = new THREE.Sphere(center.clone().applyMatrix4(inv), radius / m.matrixWorld.getMaxScaleOnAxis())
    m.frustumCulled = true
  })
}

/**
 * A character is ~10 separately drawn parts (head, hair, shirt, shoes…), each drawn
 * twice a frame (view + shadow). Parts that share the rig and a plain surface are
 * merged into ONE skinned mesh with their colours baked into vertices: same look,
 * ~10x fewer draw calls. Glass, transparent and hidden parts stay as they are.
 */
function mergeParts(root: THREE.Object3D) {
  const parts: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh && m.visible && !Array.isArray(m.material)) parts.push(m)
  })
  const groups = new Map<string, THREE.SkinnedMesh[]>()
  for (const m of parts) {
    const s = m.material as THREE.MeshStandardMaterial
    if (s.type !== 'MeshStandardMaterial' || !s.visible || s.transparent || s.map) continue
    const k = `${s.roughness}|${s.metalness}`
    groups.set(k, [...(groups.get(k) ?? []), m])
  }
  for (const list of groups.values()) {
    const ref = list[0]
    const parts = list.flatMap((mesh) => {
      if (!mesh.skeleton.bones.every((bone, i) => bone === ref.skeleton.bones[i])) return []
      const correction = bindCorrection(ref.skeleton, mesh.skeleton)
      return correction ? [{ mesh, correction, color: (mesh.material as THREE.MeshStandardMaterial).color }] : []
    })
    if (parts.length < 2) continue
    const geometry = mergePaintedGeometry(parts)
    if (!geometry) continue
    const material = (ref.material as THREE.MeshStandardMaterial).clone()
    material.color.set('#ffffff')
    material.vertexColors = true
    ref.parent!.add(bindMesh(geometry, material, ref.skeleton))
    for (const { mesh } of parts) {
      const material = mesh.material
      if (material instanceof THREE.Material) material.dispose()
      mesh.removeFromParent()
    }
  }
}

// Fold each compatible inverse-bind offset into its mesh, keeping glass draws separate.
function shareSkeleton(root: THREE.Object3D) {
  let primary: THREE.Skeleton | undefined
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof THREE.SkinnedMesh)) return
    const rig = mesh.skeleton
    const ref = primary ??= rig
    if (rig === ref || rig.bones.length !== ref.bones.length) return
    if (mesh.bindMode !== THREE.AttachedBindMode || !rig.bones.every((bone, i) => bone === ref.bones[i])) return
    const correction = bindCorrection(ref, rig)
    if (correction) mesh.bind(ref, correction.multiply(mesh.bindMatrix))
  })
}

// Three updates hidden bone matrices, but skips their draw and shadow traversal.
function hideEmptyRigs(root: THREE.Object3D) {
  root.traverse((bone) => {
    if (!(bone instanceof THREE.Bone) || bone.parent instanceof THREE.Bone) return
    let empty = true
    bone.traverseVisible(child => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Light || child instanceof THREE.Line ||
          child instanceof THREE.Points || child instanceof THREE.Sprite) empty = false
    })
    if (empty) bone.visible = false
  })
}

/** One matrix must map every donor inverse bind onto the reference skeleton. */
function bindCorrection(ref: THREE.Skeleton, donor: THREE.Skeleton) {
  const a = ref.boneInverses
  const b = donor.boneInverses
  if (!a.length || a.length !== b.length) return null
  const correction = a[0].clone().invert().multiply(b[0])
  const scratch = new THREE.Matrix4()
  return b.every((matrix, i) => {
    scratch.multiplyMatrices(a[i], correction)
    return scratch.elements.every((e, j) => Math.abs(e - matrix.elements[j]) < 1e-4 * Math.max(1, Math.abs(matrix.elements[j])))
  }) ? correction : null
}

type PaintedPart = { mesh: THREE.SkinnedMesh; correction: THREE.Matrix4; color: THREE.Color }

/** Bake inverse-bind correction and paint into the vertices before sharing a skeleton. */
function mergePaintedGeometry(parts: PaintedPart[]) {
  let geos = parts.map(({ mesh: m, correction, color: col }) => {
    const g = m.geometry.clone()
    // the GLBs are meshopt-quantized (16-bit positions/normals): expand to floats
    // before transforming, or the results get clamped back into small integers
    for (const name of ['position', 'normal']) {
      const a = g.getAttribute(name)
      if (!a || a.array instanceof Float32Array) continue
      const f = new Float32Array(a.count * a.itemSize)
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c)
      g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize))
    }
    g.applyMatrix4(correction.multiply(m.bindMatrix))
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(name)) g.deleteAttribute(name)
    g.morphAttributes = {}
    g.clearGroups()
    // parts store weights/indices in different formats (normalized bytes vs floats);
    // unify them so the merged buffers mean the same thing for every part
    const sw = g.getAttribute('skinWeight')
    const si = g.getAttribute('skinIndex')
    const w = new Float32Array(sw.count * 4)
    const ix = new Uint16Array(si.count * 4)
    for (let i = 0; i < sw.count; i++)
      for (let c = 0; c < 4; c++) {
        w[i * 4 + c] = sw.getComponent(i, c)
        ix[i * 4 + c] = si.getComponent(i, c)
      }
    g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ix, 4))
    const n = g.getAttribute('position').count
    const arr = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) (arr[i * 3] = col.r), (arr[i * 3 + 1] = col.g), (arr[i * 3 + 2] = col.b)
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
    return g
  })
  if (geos.some((g) => !g.index)) {
    geos = geos.map((g) => {
      if (!g.index) return g
      const expanded = g.toNonIndexed()
      g.dispose()
      return expanded
    })
  }
  const geometry = mergeGeometries(geos)
  for (const g of geos) g.dispose()
  return geometry
}

function bindMesh(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, rig: THREE.Skeleton) {
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.name = 'merged-parts'
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.bind(rig, new THREE.Matrix4())
  return mesh
}

function scaleBones(root: THREE.Object3D) {
  root.traverse((bone) => {
    if (bone instanceof THREE.Bone && Object.hasOwn(PROPORTIONS, bone.name)) bone.scale.setScalar(PROPORTIONS[bone.name])
  })
}

function measure(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  return new THREE.Box3().setFromObject(root, true)
}

function ground(box: THREE.Box3) {
  const h = box.max.y - box.min.y
  const scale = h > 0.01 && h < 1000 ? HEIGHT / h : 1
  return { scale, offset: -box.min.y * scale }
}

type BuiltAvatar = ReturnType<typeof buildCharacter>

function disposeAvatar(root: THREE.Object3D) {
  const skeletons = new Set<THREE.Skeleton>()
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    if (node instanceof THREE.SkinnedMesh) skeletons.add(node.skeleton)
    if (node.name === 'merged-parts') node.geometry.dispose()
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose()
  })
  for (const skeleton of skeletons) skeleton.dispose()
}

const partSuffix = { head: '_Head', body: '_Body', legs: '_Legs', feet: '_Feet' } as const
type Slot = keyof typeof partSuffix

export function partMeshes(scene: THREE.Object3D, slot: Slot, part: PartId) {
  const meshes: THREE.SkinnedMesh[] = []
  scene.traverse((node) => {
    if (!(node instanceof THREE.SkinnedMesh)) return
    const name = node.name.replace(/_\d+$/, '')
    if (name.endsWith(partSuffix[slot]) || (part === 'maker' && slot === 'body' && name === 'Backpack')) meshes.push(node)
  })
  return meshes
}

export function compatibleBind(ref: THREE.Skeleton, donor: THREE.Skeleton) {
  if (ref.bones.length !== donor.bones.length || !donor.bones.every((bone, i) => {
    const base = ref.bones[i]
    return bone.name === base.name && bone.parent?.name === base.parent?.name &&
      bone.matrix.elements.every((x, j) => Math.abs(x - base.matrix.elements[j]) < 1e-7)
  })) return null
  return bindCorrection(ref, donor)
}

const paintKey = { head: 'hair', body: 'top', legs: 'bottom', feet: 'shoes' } as const

type Simplifier = typeof import('meshoptimizer/simplifier').MeshoptSimplifier
let simplifier: Promise<Simplifier | null> | undefined

export function loadShadowSimplifier() {
  return simplifier ??= import('meshoptimizer/simplifier').then(async ({ MeshoptSimplifier }) => {
    await MeshoptSimplifier.ready
    return MeshoptSimplifier
  }).catch(() => null)
}

/** Use an inexpensive silhouette for shadows while keeping the same mesh and skeleton. */
function simplifyShadow(mesh: THREE.SkinnedMesh, simplify: Simplifier) {
  if (!simplify.supported) return
  const geometry = mesh.geometry
  const position = geometry.getAttribute('position')
  if (!(position.array instanceof Float32Array)) return
  const main = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: position.count }, (_, i) => i)
  const remap = simplify.generatePositionRemap(position.array, 3)
  const welded = main.map((i) => remap[i])
  const target = Math.max(3, Math.floor(main.length * 0.12 / 3) * 3)
  const [shadow] = simplify.simplify(welded, position.array, 3, target, 0.05, ['Permissive'])
  if (!shadow.length || shadow.length >= main.length) return
  const indices = position.count <= 65536 ? new Uint16Array(main.length + shadow.length) : new Uint32Array(main.length + shadow.length)
  indices.set(main)
  indices.set(shadow, main.length)
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.setDrawRange(0, main.length)
  mesh.onBeforeShadow = () => geometry.setDrawRange(main.length, shadow.length)
  mesh.onAfterShadow = () => geometry.setDrawRange(0, main.length)
}

export function buildTailoredCharacter(
  sources: Record<Slot, THREE.Object3D>,
  look: TailoredLook,
  shadowSimplifier: Simplifier | null,
  preset?: CharacterDef,
): BuiltAvatar | null {
  try {
    return assembleTailoredCharacter(sources, look, shadowSimplifier, preset)
  } catch (error) {
    console.warn('Could not assemble tailored avatar', error)
    return null
  }
}

function assembleTailoredCharacter(
  sources: Record<Slot, THREE.Object3D>,
  look: TailoredLook,
  shadowSimplifier: Simplifier | null,
  preset?: CharacterDef,
): BuiltAvatar {
  const root = cloneSkinned(sources.body)
  const body = partMeshes(root, 'body', look.body)[0]
  if (!body) throw new Error(`Missing body mesh for ${look.body}`)
  // Several styles share a model. Repainting a shirt must preserve that style's other colours.
  const palette = (part: PartId) => preset?.file === partFile(part) ? preset.colors : getCharacter(PART_PAINT[part].preset).colors
  const bodyPaint = palette(look.body)
  const skin = look.skin === 'default'
    ? bodyPaint.Skin ?? palette(look.head).Skin ?? SKIN_COLORS.amber
    : SKIN_COLORS[look.skin]
  const parts = PART_SLOTS.flatMap((slot) => {
    const part = look[slot]
    const config = PART_PAINT[part]
    const defaults = palette(part)
    const hair = look.hair
    const clothing = slot === 'head' ? 'default' : look[paintKey[slot]]
    const paint = slot === 'head'
      ? hair !== 'default' && HAIR_COLORS[hair]
      : clothing !== 'default' && CLOTHING_COLORS[clothing]
    const meshes = partMeshes(sources[slot], slot, part)
    if (!meshes.length) throw new Error(`Missing ${slot} mesh for ${part}`)
    return meshes.map((mesh) => {
      const correction = compatibleBind(body.skeleton, mesh.skeleton)
      const material = mesh.material
      if (!correction || !(material instanceof THREE.MeshStandardMaterial)) {
        throw new Error(`Incompatible ${slot} mesh for ${part}`)
      }
      const name = material.name
      const channels: readonly string[] = config[slot]
      const color = material.color.clone()
      if (Object.hasOwn(defaults, name)) color.set(defaults[name])
      if (name === 'Skin') {
        color.set(skin)
      } else if (name === 'Skin_Darker') {
        if (look.skin === 'default' && bodyPaint.Skin_Darker) color.set(bodyPaint.Skin_Darker)
        else color.set(skin).multiplyScalar(0.72)
      } else if (paint && channels.includes(name)) {
        color.set(paint)
      }
      return { mesh, correction, color }
    })
  })
  const geometry = mergePaintedGeometry(parts)
  if (!geometry) throw new Error('Could not merge tailored avatar geometry')
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 })
  nightLift(material)
  const remove: THREE.Mesh[] = []
  root.traverse((node) => { if (node instanceof THREE.Mesh) remove.push(node) })
  for (const node of remove) node.removeFromParent()
  const mesh = bindMesh(geometry, material, body.skeleton)
  if (shadowSimplifier) simplifyShadow(mesh, shadowSimplifier)
  root.add(mesh)
  scaleBones(root)
  const bounds = measure(root)
  const placement = ground(bounds)
  hideEmptyRigs(root)
  const maxX = Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) * placement.scale
  const maxZ = Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)) * placement.scale
  const radius = Math.max(HEIGHT * 0.8, Math.hypot(maxX, HEIGHT / 2, maxZ) + 0.15)
  return { root, ...placement, radius }
}

const boundsByModel = new WeakMap<THREE.Object3D, Map<string, { scale: number; offset: number }>>()

function characterPlacement(source: THREE.Object3D, root: THREE.Object3D, def: CharacterDef) {
  let byStyle = boundsByModel.get(source)
  if (!byStyle) boundsByModel.set(source, (byStyle = new Map()))
  // Colors do not affect placement. Hidden parts and glass change which meshes are merged.
  const style = JSON.stringify([def.rig, def.hide, def.glass, def.invisible])
  const cached = byStyle.get(style)
  if (cached) return cached

  const placement = ground(measure(root))
  byStyle.set(style, placement)
  return placement
}

export function buildCharacter(source: THREE.Object3D, def: CharacterDef, shadowSimplifier: Simplifier | null = null) {
  if (def.rig === 'robot') prepareRobot(source)
  const root = cloneSkinned(source)
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (def.hide?.includes(o.name)) o.visible = false
    if (!m.isMesh) return
    m.castShadow = true
    m.receiveShadow = true
    m.frustumCulled = false // until setCullBounds() runs on the placed character
    const restyle = (src: THREE.Material): THREE.Material => {
      if (def.glass?.includes(src.name)) return glassMaterial()
      const mat = (src as THREE.MeshStandardMaterial).clone()
      const c = def.colors[mat.name]
      if (c && mat.color) mat.color.set(c)
      if (def.invisible?.includes(mat.name)) mat.visible = false
      const metal = /metal|gold/i.test(mat.name)
      mat.roughness = metal ? 0.35 : 0.55
      mat.metalness = metal ? 0.6 : 0.05
      return mat
    }
    m.material = Array.isArray(m.material) ? m.material.map(restyle) : restyle(m.material)
    if (!Array.isArray(m.material) && !m.material.visible) m.visible = false
  })

  mergeParts(root)
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    if (shadowSimplifier && o instanceof THREE.SkinnedMesh && o.name === 'merged-parts') {
      simplifyShadow(o, shadowSimplifier)
    }
    for (const mat of Array.isArray(m.material) ? m.material : [m.material])
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial && !(mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) nightLift(mat)
  })

  if (def.rig === 'modular') scaleBones(root)

  const placement = characterPlacement(source, root, def)
  // Measuring after rebinding can change the depth order of overlapping glass.
  shareSkeleton(root)
  hideEmptyRigs(root)
  return { root, ...placement, radius: HEIGHT * 0.8 }
}

/**
 * Characters at night (design.md §7.4): the street stays dark, but people keep their colours and
 * faces. As the city lights come on, a faint lift from each part's own colour plus a cool moonlit
 * edge, strongest along the top and sides, that separates them from the street. Off by day.
 */
const NIGHT_LIFT = 0.32
const NIGHT_RIM = 0.55
function nightLift(m: THREE.Material) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = lights
    shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `{
        vec3 nv = normalize(normal);
        float edge = pow(1.0 - clamp(abs(dot(nv, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        float above = smoothstep(-0.3, 0.5, nv.y);
        outgoingLight += uNight * (diffuseColor.rgb * ${NIGHT_LIFT.toFixed(2)} + vec3(0.62, 0.72, 0.95) * edge * above * ${NIGHT_RIM.toFixed(2)});
      }
      #include <opaque_fragment>`,
    )
  }
}

type Foot = { bone: THREE.Object3D | null; lifted: boolean; last: number }

/**
 * `onStep` fires when a foot actually plants in the animation: it must clearly
 * lift, then come back down near the ground (hysteresis, so heel+toe count once).
 */
type AvatarMotion = { state: MutableRefObject<AvatarState>; onStep?: () => void }

export function Avatar({ id, look, ...motion }: AvatarMotion & { id: string; look?: Look }) {
  const appearance = look ?? lookFromCharacter(id)
  const files = avatarModelFiles(appearance)
  return (
    <ModelBoundary key={files.join('|')} file={files}>
      {appearance.kind === 'preset'
        ? <PresetAvatar key={appearance.character} character={appearance.character} {...motion} />
        : <TailoredAvatar key={id + lookKey(appearance)} look={appearance} fallbackId={id} {...motion} />}
    </ModelBoundary>
  )
}

function PresetAvatar({ character, ...motion }: AvatarMotion & { character: string }) {
  const def = getCharacter(character)
  const gltf = useGLTF(modelUrl(def.file))
  const shadowSimplifier = use(loadShadowSimplifier())
  const built = useMemo(() => buildCharacter(gltf.scene, def, shadowSimplifier), [gltf, def, shadowSimplifier])
  return <AnimatedAvatar built={built} animations={gltf.animations} rig={def.rig} {...motion} />
}

function TailoredAvatar({ look: appearance, fallbackId, ...motion }: AvatarMotion & { look: TailoredLook; fallbackId: string }) {
  const [look] = useState(appearance) // Keyed by appearance so the mixer always binds to the current skeleton.
  // Start donor requests together. Scalar cache keys share parsed GLBs with presets
  // and with other tailored looks that use any of these parts.
  for (const file of avatarModelFiles(look)) useGLTF.preload(modelUrl(file))
  const body = useGLTF(modelUrl(partFile(look.body)))
  const head = useGLTF(modelUrl(partFile(look.head)))
  const legs = useGLTF(modelUrl(partFile(look.legs)))
  const feet = useGLTF(modelUrl(partFile(look.feet)))
  const shadowSimplifier = use(loadShadowSimplifier())
  const built = useMemo(
    () => buildTailoredCharacter({ body: body.scene, head: head.scene, legs: legs.scene, feet: feet.scene }, look, shadowSimplifier, getCharacter(fallbackId)),
    [body, head, legs, feet, look, shadowSimplifier, fallbackId],
  )
  if (!built) {
    return (
      <Suspense fallback={null}>
        <Avatar id={fallbackId} {...motion} />
      </Suspense>
    )
  }
  return <AnimatedAvatar built={built} animations={body.animations} rig="modular" {...motion} />
}

function AnimatedAvatar({ built, animations, rig, state, onStep }: AvatarMotion & {
  built: BuiltAvatar
  animations: THREE.AnimationClip[]
  rig: Rig
}) {
  const group = useRef<THREE.Group>(null!)
  const { actions } = useAnimations(animations, group)
  const clips = CLIPS[rig]
  useEffect(() => () => disposeAvatar(built.root), [built])
  const current = useRef<string>('')
  const feet = useMemo<Foot[]>(() => {
    const find = (n: string) => built.root.getObjectByName(n) ?? null
    return ['FootL', 'FootR'].map((n) => ({ bone: find(n), lifted: false, last: 0 }))
  }, [built])
  const legs = useMemo(() => (clips.sit ? null : findLegs(built.root)), [built, clips])
  const range = useRef({ lo: Infinity, hi: -Infinity })
  const tmpV = useMemo(() => new THREE.Vector3(), [])
  const rootV = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    const idle = actions[clips.idle]
    idle?.reset().play()
    current.current = clips.idle
    // a sitting clip sits down once and stays down
    const sit = clips.sit ? actions[clips.sit] : null
    if (sit) {
      sit.setLoop(THREE.LoopOnce, 1)
      sit.clampWhenFinished = true
    }
    const wave = actions[clips.wave]
    if (wave) {
      wave.setLoop(THREE.LoopOnce, 1)
      // the wave hands back to idle before its last frame; holding that frame covers a late hand-off
      wave.clampWhenFinished = true
      // say hello whenever a character steps up on the select screen
      if (useGame.getState().phase === 'create') state.current.wave = true
    }
  }, [actions, clips, state])

  const bounded = useRef<object | null>(null)
  const lastShadow = useRef<boolean | undefined>(undefined)
  useFrame(() => {
    if (bounded.current !== built) {
      bounded.current = built
      lastShadow.current = undefined
      const g = group.current
      g.updateWorldMatrix(true, true)
      setCullBounds(built.root, new THREE.Vector3().setFromMatrixPosition((g.parent ?? g).matrixWorld), built.radius)
    }
    const st = state.current
    const cast = st.castShadow
    if (cast !== undefined && lastShadow.current !== cast) {
      built.root.traverseVisible(mesh => {
        if (mesh instanceof THREE.Mesh) mesh.castShadow = cast
      })
      lastShadow.current = cast
    }
    const sit = st.sit ?? 0
    // after the mixer has posed the clip (useAnimations runs first): bend the legs onto the seat
    if (legs) group.current.position.y = built.offset - seatLegs(group.current, legs, sit, st.seat ?? 0)
    // one wave per request, played to (nearly) its end; walking, running or a sitting clip cut it short
    const wave = actions[clips.wave]
    const free = st.mode === 'idle' && !(clips.sit && sit > 0.5)
    const waving = current.current === clips.wave
    const fading = !!wave && wave.isScheduled() && wave.enabled && wave.getEffectiveWeight() > 0
    const startWave = st.wave && free && !!wave && !waving && !fading
    st.wave = false
    const keepWaving = waving && free && !!wave && wave.time < wave.getClip().duration - FADE
    const next = clips.sit && sit > 0.5 ? clips.sit : startWave || keepWaving ? clips.wave : clips[st.mode]
    if (next !== current.current) {
      const from = actions[current.current]
      const to = actions[next]
      if (to) {
        from?.fadeOut(FADE)
        to.reset().fadeIn(FADE).play()
        current.current = next
      }
    }
    const walk = actions[clips.walk]
    const run = actions[clips.run]
    const stride = STRIDE[rig]
    if (walk) walk.timeScale = THREE.MathUtils.clamp(st.speed / stride.walk, 0.8, 2.2)
    if (run) run.timeScale = THREE.MathUtils.clamp(st.speed / stride.run, 0.8, 1.6)

    // --- footfalls ---------------------------------------------------------
    if (!onStep || st.audible === false || st.mode === 'idle' || !group.current) {
      range.current.lo = Infinity
      range.current.hi = -Infinity
      return
    }
    group.current.getWorldPosition(rootV)
    const r = range.current
    const now = performance.now()
    for (const f of feet) {
      if (!f.bone) continue
      f.bone.updateWorldMatrix(true, false)
      const h = tmpV.setFromMatrixPosition(f.bone.matrixWorld).y - rootV.y
      r.lo = Math.min(r.lo + 0.0004, h)
      r.hi = Math.max(r.hi - 0.0004, h)
      const span = r.hi - r.lo
      if (span < 0.03) continue
      if (h > r.lo + span * 0.55) f.lifted = true
      else if (f.lifted && h < r.lo + span * 0.18 && now - f.last > 200) {
        f.lifted = false
        f.last = now
        onStep()
      }
    }
  })

  return (
    <group ref={group} scale={built.scale} position={[0, built.offset, 0]}>
      <primitive object={built.root} />
    </group>
  )
}

export function startAvatarPreloads() {
  void loadShadowSimplifier()
  const preloadModel = (file: string) => useGLTF.preload(modelUrl(file))
  const preloadCast = (district: ReturnType<typeof useGame.getState>['district']) => {
    for (const file of residentModelFiles(district)) preloadModel(file)
  }
  const landing = useGame.getState().district
  const preloadMember = (me: ReturnType<typeof useDirectory.getState>['me']) => {
    const appearance = me ? profileRowLook(me) ?? lookFromCharacter(me.character) : useGuestPlayer.getState().look
    for (const file of avatarModelFiles(appearance ?? lookFromCharacter('invisible'))) preloadModel(file)
  }
  preloadMember(useDirectory.getState().me)
  preloadCast(landing)
  const unsubscribeGame = useGame.subscribe((state, previous) => {
    const district = state.travel?.to ?? state.district
    if (district !== (previous.travel?.to ?? previous.district)) preloadCast(district)
    if (state.phase === 'create' && previous.phase !== 'create') {
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
      if (!isTouch && !connection?.saveData && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')) {
        for (const file of ALL_FILES) preloadModel(file)
      }
    }
  })
  const unsubscribeDirectory = useDirectory.subscribe(({ me, real }, previous) => {
    if (me !== previous.me) preloadMember(me)
    if (real !== previous.real) {
      const { travel, district } = useGame.getState()
      preloadCast(travel?.to ?? district)
    }
  })
  return () => {
    unsubscribeGame()
    unsubscribeDirectory()
  }
}
