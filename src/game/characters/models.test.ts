import { readFile, readdir } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { Box3, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer'
import { useGLTF } from '@react-three/drei'
import type { ProfileRow } from '@/lib/supabase'
import { getDistrict } from '../districts/active'
import { useDirectory } from '../people/directory'
import { useGame } from '../store'
import { buildCharacter, startAvatarPreloads } from './Avatar'
import { modelUrl } from './modelUrl'
import { ALL_FILES, CLIPS, ROSTER, getCharacter } from './roster'

vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))

const models = new URL('../../../public/models/', import.meta.url)

describe('shipped avatars', () => {
  it('can play the retained clips and keeps precise placement across mounts', async () => {
    const characterFiles = await readdir(new URL('characters/', models))
    expect(ALL_FILES.toSorted()).toEqual([
      ...characterFiles.filter((file) => file.endsWith('.glb')).map((file) => `/models/characters/${file}`),
      '/models/robot.glb',
    ].sort())

    const styles = ROSTER.flatMap((c) =>
      c.alt ? [getCharacter(c.id), getCharacter(`${c.id}:${c.gender === 'm' ? 'f' : 'm'}`)] : [getCharacter(c.id)],
    )
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    for (const file of ALL_FILES) {
      const path = new URL(file.replace('/models/', ''), models)
      const bytes = await readFile(path)
      const gltf = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
      const rig = file === '/models/robot.glb' ? 'robot' : 'modular'
      expect(gltf.animations.map((clip) => clip.name).sort(), file).toEqual(Object.values(CLIPS[rig]).sort())
      for (const style of styles.filter((style) => style.file === file)) {
        const first = buildCharacter(gltf.scene, style)
        const second = buildCharacter(gltf.scene, style)
        expect(second.root).not.toBe(first.root)
        second.root.updateMatrixWorld(true)
        second.root.traverse((node) => {
          const mesh = node as SkinnedMesh
          if (mesh.isSkinnedMesh) mesh.skeleton.update()
        })
        const precise = new Box3().setFromObject(second.root, true)
        expect(precise.min.y * second.scale + second.offset, style.id).toBeCloseTo(0, 6)
        expect(precise.max.y * second.scale + second.offset, style.id).toBeCloseTo(1.75, 6)
      }
    }
  })
})

it('versions every model URL by the shipped bytes, so a changed GLB never comes from a stale cache', async () => {
  const { createHash } = await import('node:crypto')
  const manifest = JSON.parse(
    await readFile(new URL('./modelHashes.generated.json', import.meta.url), 'utf8'),
  ) as Record<string, string>
  const shipped = [
    ...(await readdir(new URL('characters/', models))).filter((f) => f.endsWith('.glb')).map((f) => `/models/characters/${f}`),
    ...(await readdir(models)).filter((f) => f.endsWith('.glb')).map((f) => `/models/${f}`),
  ].sort()
  expect(Object.keys(manifest).sort()).toEqual(shipped)
  for (const file of shipped) {
    const bytes = await readFile(new URL(file.replace('/models/', ''), models))
    expect(createHash('sha256').update(bytes).digest('hex'), `${file}: run node scripts/models/optimize.mjs`).toBe(manifest[file])
  }
})

it('preloads the landing cast before district registration and the member look before Enter', () => {
  expect(getDistrict('raffles')).toBeUndefined()
  const preload = vi.spyOn(useGLTF, 'preload').mockImplementation(() => {})
  const stop = startAvatarPreloads()
  try {
    expect(new Set(preload.mock.calls.map(([url]) => url))).toEqual(new Set([
      '/models/characters/developer.glb',
      '/models/characters/hero.glb',
      '/models/characters/investor.glb',
      '/models/characters/maker.glb',
      '/models/characters/pm.glb',
    ].map(modelUrl)))
    const member: ProfileRow = {
      id: 'member', name: 'Member', role: 'Tester', company: null, location: 'Raffles Place', building: null,
      previously: null, open_to_work: false, skills: [], portfolio: null, linkedin: null, x: null, character: 'bot',
      spot: '', status: 'approved', created_at: '2026-01-01T00:00:00Z',
    }
    useDirectory.setState({ me: member, loaded: true })
    expect(useGame.getState().phase).toBe('intro')
    expect(preload).toHaveBeenLastCalledWith(modelUrl('/models/robot.glb'))
  } finally {
    stop()
    useDirectory.setState(useDirectory.getInitialState())
    preload.mockRestore()
  }
})

it('checks every part against every body at the decoded joint transforms and inverse binds', async () => {
  const { COMPATIBLE_PARTS, PART_SLOTS, feetForLegs, partFile } = await import('./look')
  const { compatibleBind, partMeshes } = await import('./Avatar')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const ids = [...COMPATIBLE_PARTS.f, ...COMPATIBLE_PARTS.m]
  expect(ids.map(partFile).sort()).toEqual(ALL_FILES.filter((file) => file !== '/models/robot.glb').sort())
  const scenes = await Promise.all(ids.map(async (id) => {
    const bytes = await readFile(new URL(partFile(id).replace('/models/', ''), models))
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
    return { id, scene }
  }))
  const verticalBounds = (scene: typeof scenes[number], slot: 'legs' | 'feet') => {
    const bounds = new Box3()
    for (const mesh of partMeshes(scene.scene, slot, scene.id)) bounds.expandByObject(mesh, true)
    return bounds
  }
  for (const body of scenes) {
    const sameFamily = scenes.filter(({ id }) => COMPATIBLE_PARTS.f.some((f) => f === id) === COMPATIBLE_PARTS.f.some((f) => f === body.id))
    const pants = verticalBounds(body, 'legs')
    const connected = sameFamily.filter((shoe) => pants.min.y - verticalBounds(shoe, 'feet').max.y <= 0.02)
    expect([...feetForLegs(body.id)].sort()).toEqual(connected.map(({ id }) => id).sort())
    const ref = partMeshes(body.scene, 'body', body.id)[0].skeleton
    expect(ref.bones).toHaveLength(62)
    for (const donor of scenes) {
      for (const slot of PART_SLOTS) {
        const meshes = partMeshes(donor.scene, slot, donor.id)
        expect(meshes.length, `${donor.id} ${slot}`).toBeGreaterThan(0)
        const family: readonly string[] = COMPATIBLE_PARTS.f
        const expected = family.includes(body.id) === family.includes(donor.id)
        for (const mesh of meshes) {
          expect(Boolean(compatibleBind(ref, mesh.skeleton)), `${body.id} / ${donor.id} ${slot} ${mesh.name}`).toBe(expected)
        }
      }
    }
  }
})

it('builds one grounded, painted mesh from different GLBs and keeps helmet hair paint invisible', async () => {
  const { Color, SkinnedMesh } = await import('three')
  const { buildTailoredCharacter, loadShadowSimplifier } = await import('./Avatar')
  const simplify = await loadShadowSimplifier()
  const { CLOTHING_COLORS, HAIR_COLORS, SKIN_COLORS, avatarModelFiles, partFile } = await import('./look')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const look = {
    version: 1, kind: 'tailored', head: 'swat_m', body: 'developer', legs: 'pm', feet: 'maker',
    hair: 'rose', top: 'ochre', bottom: 'teal', shoes: 'flame', skin: 'sand',
  } as const
  const byFile = new Map(await Promise.all(avatarModelFiles(look).map(async (file) => {
    const bytes = await readFile(new URL(file.replace('/models/', ''), models))
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
    return [file, scene] as const
  })))
  const sources = {
    head: byFile.get(partFile(look.head))!, body: byFile.get(partFile(look.body))!,
    legs: byFile.get(partFile(look.legs))!, feet: byFile.get(partFile(look.feet))!,
  }
  const built = buildTailoredCharacter(sources, look, simplify)
  const meshes: InstanceType<typeof SkinnedMesh>[] = []
  built.root.traverse((node) => { if (node instanceof SkinnedMesh) meshes.push(node) })
  expect(meshes).toHaveLength(1)
  const [mesh] = meshes
  expect(mesh.geometry.groups).toHaveLength(0)
  const mainIndices = mesh.geometry.drawRange.count
  expect(mainIndices / 3).toBe(6570)
  const shadowIndices = (mesh.geometry.index?.count ?? 0) - mainIndices
  expect(shadowIndices).toBeGreaterThan(0)
  expect(shadowIndices).toBeLessThan(mainIndices * 0.23)
  const bounds = new Box3().setFromObject(built.root, true)
  expect(bounds.min.y * built.scale + built.offset).toBeCloseTo(0, 6)
  expect(bounds.max.y * built.scale + built.offset).toBeCloseTo(1.75, 6)
  const colors = mesh.geometry.getAttribute('color')
  const hasColor = (hex: string) => {
    const c = new Color(hex)
    return Array.from({ length: colors.count }, (_, i) => i).some((i) =>
      Math.abs(c.r - colors.getX(i)) + Math.abs(c.g - colors.getY(i)) + Math.abs(c.b - colors.getZ(i)) < 1e-6,
    )
  }
  for (const hex of [CLOTHING_COLORS.ochre, CLOTHING_COLORS.teal, CLOTHING_COLORS.flame, SKIN_COLORS.sand]) expect(hasColor(hex)).toBe(true)
  expect(hasColor(HAIR_COLORS.rose)).toBe(false)
  const repaint = buildTailoredCharacter(sources, { ...look, hair: 'powder' }, simplify)
  const helmet = repaint.root.getObjectByName(mesh.name)
  expect(helmet).toBeInstanceOf(SkinnedMesh)
  if (helmet instanceof SkinnedMesh) expect(helmet.geometry.getAttribute('color').array).toEqual(colors.array)
})

it('keeps the whole tailored silhouette inside the cull sphere during the modular clips and seat pose', async () => {
  const { AnimationMixer, Group, Vector3 } = await import('three')
  const { buildTailoredCharacter, loadShadowSimplifier } = await import('./Avatar')
  const simplify = await loadShadowSimplifier()
  const { findLegs, seatLegs } = await import('../sit/pose')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const load = async (file: string) => {
    const bytes = await readFile(new URL('characters/' + file + '.glb', models))
    return loader.parseAsync(Uint8Array.from(bytes).buffer, '')
  }
  const [moonshot, maker, swat, rockstar] = await Promise.all(['moonshot', 'maker', 'swat_m', 'rockstar'].map(load))
  const look = {
    version: 1, kind: 'tailored', head: 'moonshot', body: 'maker', legs: 'swat_m', feet: 'rockstar',
    hair: 'default', top: 'default', bottom: 'default', shoes: 'default', skin: 'default',
  } as const
  const built = buildTailoredCharacter({ head: moonshot.scene, body: maker.scene, legs: swat.scene, feet: rockstar.scene }, look, simplify)
  const feet = new Group()
  const rig = new Group()
  feet.add(rig)
  rig.scale.setScalar(built.scale)
  rig.position.y = built.offset
  rig.add(built.root)
  const mixer = new AnimationMixer(rig)
  const center = new Vector3(0, 1.75 / 2, 0)
  const withinCullSphere = () => {
    feet.updateMatrixWorld(true)
    const { min, max } = new Box3().setFromObject(rig, true)
    const far = new Vector3(...[min.x, min.y, min.z].map((x, i) =>
      Math.max(Math.abs(x - center.getComponent(i)), Math.abs(max.getComponent(i) - center.getComponent(i))),
    ))
    expect(far.length()).toBeLessThan(built.radius)
  }
  for (const clip of maker.animations) {
    const action = mixer.clipAction(clip).play()
    for (let i = 0; i < 6; i++) {
      mixer.setTime(clip.duration * i / 6)
      withinCullSphere()
    }
    action.stop()
  }
  const legs = findLegs(built.root)
  expect(legs).not.toBeNull()
  if (!legs) return
  seatLegs(rig, legs, 0, 0.41)
  rig.position.y = built.offset - seatLegs(rig, legs, 1, 0.41)
  withinCullSphere()
})
