import { expect, it, vi } from 'vitest'
import { PerspectiveCamera, Scene } from 'three'
import type { WebGLRenderer, WebGLRenderTarget } from 'three'
import { CityAOPass } from './DesktopAO'

vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('n8ao', () => ({
  N8AOPostPass: class {
    constructor(protected scene: Scene) {}
    render(renderer: WebGLRenderer) {
      expect(this.scene.matrixWorldAutoUpdate).toBe(false)
      expect(renderer.shadowMap.autoUpdate).toBe(false)
      expect(renderer.shadowMap.needsUpdate).toBe(false)
      throw new Error('failed AO draw')
    }
  },
}))

it.each([[true, true, false], [false, false, true], [true, false, false]])(
  'restores matrix and shadow settings after a failed AO draw (%s, %s, %s)',
  (matrices, autoUpdate, needsUpdate) => {
    const scene = new Scene()
    scene.matrixWorldAutoUpdate = matrices
    const pass = new CityAOPass(scene, new PerspectiveCamera())
    const renderer = { shadowMap: { autoUpdate, needsUpdate } } as WebGLRenderer
    const target = {} as WebGLRenderTarget
    expect(() => pass.render(renderer, target, target)).toThrow('failed AO draw')
    expect(scene.matrixWorldAutoUpdate).toBe(matrices)
    expect(renderer.shadowMap).toEqual({ autoUpdate, needsUpdate })
  },
)
