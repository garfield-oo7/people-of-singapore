import { expect, it, vi } from 'vitest'
import { PerspectiveCamera, Scene } from 'three'
import type { WebGLRenderer, WebGLRenderTarget } from 'three'
import { CityAOPass } from './DesktopAO'

vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('n8ao', () => ({
  N8AOPostPass: class {
    constructor(protected scene: Scene) {}
    render() {
      expect(this.scene.matrixWorldAutoUpdate).toBe(false)
      throw new Error('failed AO draw')
    }
  },
}))

it.each([true, false])('restores city matrix updates after a failed render (initially %s)', previous => {
  const scene = new Scene()
  scene.matrixWorldAutoUpdate = previous
  const pass = new CityAOPass(scene, new PerspectiveCamera())
  const target = {} as WebGLRenderTarget
  expect(() => pass.render({} as WebGLRenderer, target, target)).toThrow('failed AO draw')
  expect(scene.matrixWorldAutoUpdate).toBe(previous)
})
