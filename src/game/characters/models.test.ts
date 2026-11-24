import { readFile, readdir } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { Box3, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer'
import { buildCharacter } from './Avatar'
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
