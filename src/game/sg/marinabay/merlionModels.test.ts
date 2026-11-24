import { readFile } from 'node:fs/promises'
import { getBounds, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { useGLTF } from '@react-three/drei'
import { MeshoptDecoder } from 'meshoptimizer'
import { expect, it, vi } from 'vitest'
import { modelUrl } from '../../characters/modelUrl'
import { cubFile, preloadMerlionModels, statueFile, useMerlionModel } from './merlionModels'

vi.mock('@react-three/drei', () => ({
  useGLTF: Object.assign(vi.fn(), { preload: vi.fn() }),
}))

it('enables meshopt for Merlion renders and preloads', () => {
  useMerlionModel(false)
  useMerlionModel(true)
  preloadMerlionModels()
  expect(useGLTF).toHaveBeenCalledWith(modelUrl(statueFile), false, true)
  expect(useGLTF).toHaveBeenCalledWith(modelUrl(cubFile), false, true)
  expect(useGLTF.preload).toHaveBeenCalledWith(modelUrl(statueFile), false, true)
  expect(useGLTF.preload).toHaveBeenCalledWith(modelUrl(cubFile), false, true)
})

it.each([
  { file: statueFile, triangles: 34528, min: [-3.2, 0, -2.07], max: [3.2, 8.700665, 2.07] },
  { file: cubFile, triangles: 7282, min: [-1.74, 0.01, -1.74], max: [1.74, 2.266, 1.74] },
])('requires meshopt and preserves the metre geometry of $file', async ({ file, triangles, min, max }) => {
  const bytes = await readFile(new URL(`../../../../public${file}`, import.meta.url))
  const loader = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  await expect(loader.readBinary(bytes)).rejects.toThrow(/meshopt.decoder/)
  await MeshoptDecoder.ready
  const root = (await loader.registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).readBinary(bytes)).getRoot()
  let indices = 0
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) indices += primitive.getIndices()?.getCount() ?? 0
  }
  expect(indices / 3).toBe(triangles)
  const scene = root.getDefaultScene()
  if (!scene) throw new Error(`No scene in ${file}`)
  const bounds = getBounds(scene)
  for (const [axis, value] of min.entries()) expect(Math.abs(bounds.min[axis] - value)).toBeLessThan(0.0001)
  for (const [axis, value] of max.entries()) expect(Math.abs(bounds.max[axis] - value)).toBeLessThan(0.0001)
})
