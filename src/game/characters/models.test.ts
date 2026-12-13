import { readFile, readdir } from 'node:fs/promises'
import { assert, describe, expect, it, vi } from 'vitest'
import { AnimationMixer, Box3, Group, MeshStandardMaterial, SkinnedMesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MeshoptDecoder } from 'meshoptimizer'
import { useGLTF } from '@react-three/drei'
import type { ProfileRow } from '@/lib/supabase'
import { getDistrict } from '../districts/active'
import { useDirectory } from '../people/directory'
import { useGame } from '../store'
import { buildCharacter, buildTailoredCharacter, loadShadowSimplifier, partMeshes, startAvatarPreloads } from './Avatar'
import { COMPATIBLE_PARTS, PART_PAINT, PART_SLOTS, feetForLegs, partFile, type TailoredLook } from './look'
import { modelUrl } from './modelUrl'
import { ALL_FILES, CLIPS, ROSTER, getCharacter } from './roster'

vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))

const models = new URL('../../../public/models/', import.meta.url)

describe('shipped avatars', () => {
  it('draws the four guest glass parts independently while sharing one animated skeleton', async () => {
    const guest = getCharacter('invisible')
    const bytes = await readFile(new URL(guest.file.replace('/models/', ''), models))
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const gltf = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
    const { root, scale } = buildCharacter(gltf.scene, guest)
    // The original guest scale breaks depth ties between the four transparent draws.
    expect(scale).toBeCloseTo(0.9162620731583623, 12)
    const meshes: SkinnedMesh[] = []
    root.traverseVisible((node) => { if (node instanceof SkinnedMesh) meshes.push(node) })
    const glass = meshes.filter(({ material }) => !Array.isArray(material) && material.transparent)
    expect(glass.map(m => m.name).sort()).toEqual(['Casual_Body_2', 'Casual_Head_1', 'Casual_Head_4', 'Casual_Legs_1'])
    expect(new Set(meshes.map(m => m.skeleton)).size).toBe(1)
    for (const mesh of glass) {
      const original = gltf.scene.getObjectByName(mesh.name)
      assert(original instanceof SkinnedMesh)
      for (const [i, inverse] of mesh.skeleton.boneInverses.entries()) {
        const actual = inverse.clone().multiply(mesh.bindMatrix)
        const expected = original.skeleton.boneInverses[i].clone().multiply(original.bindMatrix)
        expect(Math.max(...actual.elements.map((v, j) => Math.abs(v - expected.elements[j])))).toBeLessThan(1e-5)
      }
    }
    const mixer = new AnimationMixer(root)
    const walk = gltf.animations.find(clip => clip.name === CLIPS[guest.rig].walk)
    assert(walk)
    mixer.clipAction(walk).play()
    const foot = root.getObjectByName('FootL')!
    root.updateMatrixWorld(true)
    const rest = foot.matrixWorld.clone()
    mixer.update(walk.duration * 0.25)
    root.updateMatrixWorld(true)
    expect(foot.matrixWorld.equals(rest)).toBe(false)
  })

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
    const simplify = await loadShadowSimplifier()
    assert(simplify?.supported)
    let simplified = 0
    for (const file of ALL_FILES) {
      const path = new URL(file.replace('/models/', ''), models)
      const bytes = await readFile(path)
      const gltf = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
      const rig = file === '/models/robot.glb' ? 'robot' : 'modular'
      if (rig === 'modular') {
        gltf.scene.traverse((mesh) => {
          if (!(mesh instanceof SkinnedMesh)) return
          const g = mesh.geometry
          assert(g.index)
          const reference = toCreasedNormals(g, 55 * Math.PI / 180)
          const normal = g.getAttribute('normal')
          const expected = reference.getAttribute('normal')
          let maxError = 0
          for (let i = 0; i < g.index.count; i++) {
            for (let c = 0; c < 3; c++) {
              const error = normal.getComponent(g.index.getX(i), c) - expected.getComponent(i, c)
              maxError = Math.max(maxError, Math.abs(error))
            }
          }
          expect(maxError, file).toBeLessThan(1 / 32767)
          reference.dispose()
        })
      }
      expect(gltf.animations.map((clip) => clip.name).sort(), file).toEqual(Object.values(CLIPS[rig]).sort())
      for (const style of styles.filter((style) => style.file === file)) {
        const first = buildCharacter(gltf.scene, style)
        const second = buildCharacter(gltf.scene, style, simplify)
        expect(second.root).not.toBe(first.root)
        second.root.updateMatrixWorld(true)
        second.root.traverse((node) => {
          const mesh = node as SkinnedMesh
          if (mesh.isSkinnedMesh) mesh.skeleton.update()
        })
        const precise = new Box3().setFromObject(second.root, true)
        expect(precise.min.y * second.scale + second.offset, style.id).toBeCloseTo(0, 6)
        expect(precise.max.y * second.scale + second.offset, style.id).toBeCloseTo(1.75, 6)
        const firstMeshes: SkinnedMesh[] = []
        const touchMeshes: SkinnedMesh[] = []
        first.root.traverse((mesh) => { if (mesh instanceof SkinnedMesh) firstMeshes.push(mesh) })
        second.root.traverse((mesh) => { if (mesh instanceof SkinnedMesh) touchMeshes.push(mesh) })
        expect(touchMeshes.map((mesh) => mesh.name)).toEqual(firstMeshes.map((mesh) => mesh.name))
        for (const [i, { geometry: touch }] of touchMeshes.entries()) {
          const { geometry: desktop } = firstMeshes[i]
          if (touch.drawRange.count === Infinity) {
            expect(touch.index?.array).toEqual(desktop.index?.array)
            continue
          }
          simplified++
          const count = desktop.index?.count ?? desktop.getAttribute('position').count
          expect(touch.drawRange).toEqual({ start: 0, count })
          expect(Object.keys(touch.attributes)).toEqual(Object.keys(desktop.attributes))
          for (const [name, attribute] of Object.entries(touch.attributes)) {
            const source = desktop.getAttribute(name).array
            const actual = attribute.array
            expect(Buffer.from(actual.buffer, actual.byteOffset, actual.byteLength)
              .equals(Buffer.from(source.buffer, source.byteOffset, source.byteLength)), name).toBe(true)
          }
          const index = touch.index
          assert(index)
          expect(index.count - count).toBeGreaterThan(0)
          expect(index.count - count).toBeLessThan(count)
          expect(index.array.slice(0, count).every((vertex, j) => vertex === (desktop.index?.getX(j) ?? j))).toBe(true)
        }
      }
    }
    expect(simplified).toBeGreaterThanOrEqual(styles.length)
  }, 30_000) // decodes all 14 GLBs; past 5 s on a loaded machine (P1a Gemini review)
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
  const { compatibleBind } = await import('./Avatar')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const ids = [...COMPATIBLE_PARTS.f, ...COMPATIBLE_PARTS.m]
  expect(ids.map(partFile).sort()).toEqual(ALL_FILES.filter((file) => file !== '/models/robot.glb').sort())
  const scenes = await Promise.all(ids.map(async (id) => {
    const bytes = await readFile(new URL(partFile(id).replace('/models/', ''), models))
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
    return { id, scene }
  }))
  const vertex = new Vector3()
  const ankles = scenes.map(({ id, scene }) => {
    scene.updateMatrixWorld(true)
    const extents = (slot: 'legs' | 'feet', extreme: typeof Math.min, initial: number) => {
      const y = [initial, initial]
      for (const mesh of partMeshes(scene, slot, id)) {
        const vertices = mesh.geometry.getAttribute('position').count
        for (let i = 0; i < vertices; i++) {
          mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld)
          const side = vertex.x < 0 ? 0 : 1
          y[side] = extreme(y[side], vertex.y)
        }
      }
      expect(y.every(Number.isFinite), `${id} ${slot} has vertices for both ankles`).toBe(true)
      return y
    }
    return { id, hems: extents('legs', Math.min, Infinity), cuffs: extents('feet', Math.max, -Infinity) }
  })
  const female: readonly string[] = COMPATIBLE_PARTS.f
  for (const { id: legs, hems } of ankles) {
    const connected = ankles.filter(({ id, cuffs }) =>
      female.includes(id) === female.includes(legs) && hems.every((hem, side) => hem - cuffs[side] <= 0.015),
    )
    expect([...feetForLegs(legs)].sort(), legs).toEqual(connected.map(({ id }) => id).sort())
  }
  for (const body of scenes) {
    const ref = partMeshes(body.scene, 'body', body.id)[0].skeleton
    expect(ref.bones).toHaveLength(62)
    for (const donor of scenes) {
      for (const slot of PART_SLOTS) {
        const meshes = partMeshes(donor.scene, slot, donor.id)
        expect(meshes.length, `${donor.id} ${slot}`).toBeGreaterThan(0)
        const expected = female.includes(body.id) === female.includes(donor.id)
        for (const mesh of meshes) {
          expect(Boolean(compatibleBind(ref, mesh.skeleton)), `${body.id} / ${donor.id} ${slot} ${mesh.name}`).toBe(expected)
        }
      }
    }
  }
})

it('keeps paint coverage on each donor surface (hair, top, bottom, shoes)', async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const coverage = Object.fromEntries(await Promise.all(
    [...COMPATIBLE_PARTS.f, ...COMPATIBLE_PARTS.m].map(async (id) => {
      const bytes = await readFile(new URL(partFile(id).replace('/models/', ''), models))
      const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
      return [id, PART_SLOTS.map((slot) => {
        const channels: readonly string[] = PART_PAINT[id][slot]
        const matched = new Set<string>()
        let painted = 0
        let total = 0
        for (const mesh of partMeshes(scene, slot, id)) {
          assert(mesh.material instanceof MeshStandardMaterial)
          const triangles = (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3
          total += triangles
          if (channels.includes(mesh.material.name)) {
            matched.add(mesh.material.name)
            painted += triangles
          }
        }
        expect([...matched].sort(), `${id} ${slot}`).toEqual([...channels].sort())
        return `${painted}/${total}`
      })]
    }),
  ))
  expect(coverage).toEqual({
    adventurer_f: ['286/646', '1570/4062', '496/1328', '772/772'],
    creative: ['2168/2526', '488/2654', '706/706', '428/538'],
    designer: ['824/1386', '456/3118', '662/732', '470/720'],
    formal_f: ['2088/2542', '256/2594', '134/482', '240/490'],
    founder: ['2168/2526', '746/2738', '696/696', '408/522'],
    hero: ['2035/2581', '444/3238', '256/544', '200/634'],
    developer: ['1444/1888', '1258/3048', '482/758', '256/512'],
    investor: ['1984/2456', '872/2916', '734/734', '528/528'],
    maker: ['3148/3620', '2474/5276', '718/822', '328/480'],
    moonshot: ['0/4854', '1074/4022', '72/1106', '576/576'],
    pm: ['1212/1684', '742/2806', '734/734', '320/552'],
    rockstar: ['752/1244', '474/2958', '722/746', '408/552'],
    swat_m: ['0/2308', '692/3106', '1054/1778', '560/560'],
  })
})

it('returns an assembly failure when the downloaded look is missing a part', async () => {
  const look = {
    version: 1, kind: 'tailored', head: 'designer', body: 'designer', legs: 'designer', feet: 'designer',
    hair: 'default', top: 'default', bottom: 'default', shoes: 'default', skin: 'default',
  } satisfies TailoredLook
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const bytes = await readFile(new URL('characters/designer.glb', models))
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
  const sources = { head: scene, body: scene, legs: scene, feet: scene }
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    expect(buildTailoredCharacter({ ...sources, feet: new Group() }, look, null)).toBeNull()
    expect(buildTailoredCharacter(sources, look, null)).not.toBeNull()
  } finally {
    warn.mockRestore()
  }
})

it('builds one grounded, painted mesh from different GLBs and keeps helmet hair paint invisible', async () => {
  const { Color } = await import('three')
  const simplify = await loadShadowSimplifier()
  const { CLOTHING_COLORS, HAIR_COLORS, SKIN_COLORS, avatarModelFiles } = await import('./look')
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
  assert(built)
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
  assert(repaint)
  const helmet = repaint.root.getObjectByName(mesh.name)
  expect(helmet).toBeInstanceOf(SkinnedMesh)
  if (helmet instanceof SkinnedMesh) expect(helmet.geometry.getAttribute('color').array).toEqual(colors.array)
})

it('keeps the whole tailored silhouette inside the cull sphere during the modular clips and seat pose', async () => {
  const { AnimationMixer } = await import('three')
  const simplify = await loadShadowSimplifier()
  const { findLegs, seatLegs } = await import('../sit/pose')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const load = async (file: string) => {
    const bytes = await readFile(new URL('characters/' + file + '.glb', models))
    return loader.parseAsync(Uint8Array.from(bytes).buffer, '')
  }
  const [moonshot, maker, swat] = await Promise.all(['moonshot', 'maker', 'swat_m'].map(load))
  const look = {
    version: 1, kind: 'tailored', head: 'moonshot', body: 'maker', legs: 'swat_m', feet: 'moonshot',
    hair: 'default', top: 'default', bottom: 'default', shoes: 'default', skin: 'default',
  } as const
  const built = buildTailoredCharacter({ head: moonshot.scene, body: maker.scene, legs: swat.scene, feet: moonshot.scene }, look, simplify)
  assert(built)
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

it('keeps the selected style’s skin tone when repainting clothes on a shared model', async () => {
  const { Color } = await import('three')
  const { customOutfit } = await import('../guestPlayer')
  const preset = getCharacter('rockstar:f')
  const outfit = customOutfit(preset.id)
  assert(outfit)
  const bytes = await readFile(new URL(preset.file.replace('/models/', ''), models))
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '')
  const built = buildTailoredCharacter({ head: scene, body: scene, legs: scene, feet: scene }, { ...outfit, top: 'teal' }, null, preset)
  assert(built)
  const mesh = built.root.children.find(node => node instanceof SkinnedMesh)
  assert(mesh instanceof SkinnedMesh)
  const colours = mesh.geometry.getAttribute('color')
  const expected = new Color(preset.colors.Skin)
  expect(Array.from({ length: colours.count }, (_, i) => i).some(i =>
    Math.abs(colours.getX(i) - expected.r) + Math.abs(colours.getY(i) - expected.g) + Math.abs(colours.getZ(i) - expected.b) < 1e-6,
  )).toBe(true)
})
