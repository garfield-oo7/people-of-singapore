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
