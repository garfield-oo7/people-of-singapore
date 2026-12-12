declare module 'n8ao' {
  import { Pass } from 'postprocessing'
  import type { Camera, Color, Scene, WebGLRenderer, WebGLRenderTarget } from 'three'

  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera)
    configuration: {
      color: Color
      aoRadius: number
      distanceFalloff: number
      intensity: number
      denoiseSamples: number
      halfRes: boolean
    }
    setQualityMode(quality: 'Performance' | 'Medium'): void
    render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, outputBuffer: WebGLRenderTarget): void
  }
}
