import { useGLTF } from '@react-three/drei'
import { modelUrl } from '../../characters/modelUrl'

export const statueFile = '/models/merlion.glb'
export const cubFile = '/models/merlion-cub.glb'
const decoders = [false, true] as const // Draco off, meshopt on.

export function useMerlionModel(cub: boolean) {
  return useGLTF(modelUrl(cub ? cubFile : statueFile), ...decoders)
}

export function preloadMerlionModels() {
  useGLTF.preload(modelUrl(statueFile), ...decoders)
  useGLTF.preload(modelUrl(cubFile), ...decoders)
}
