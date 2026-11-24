import { useGLTF } from '@react-three/drei'

export const statueFile = '/models/merlion.glb'
export const cubFile = '/models/merlion-cub.glb'
const decoders = [false, true] as const // Draco off, meshopt on.

export function useMerlionModel(cub: boolean) {
  return useGLTF(cub ? cubFile : statueFile, ...decoders)
}

export function preloadMerlionModels() {
  useGLTF.preload(statueFile, ...decoders)
  useGLTF.preload(cubFile, ...decoders)
}
