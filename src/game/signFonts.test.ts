import { expect, it, vi } from 'vitest'
import { useFontsReady } from './textures'

vi.mock('@/lib/palette', () => import('../lib/palette'))

it('keeps signs suspended for a late script face even if a Latin fallback failed', async () => {
  const tamil = Promise.withResolvers<FontFace[]>()
  const load = (font: string) => {
    if (font.includes('Tamil')) return tamil.promise
    if (font.includes('Barlow')) return Promise.reject(new Error('Missing local fallback'))
    return Promise.resolve([])
  }
  vi.stubGlobal('document', { documentElement: {}, fonts: { load } })
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => 'Barlow' }))
  try {
    function read() {
      try {
        useFontsReady()
        return 'ready'
      } catch (pending) {
        if (!(pending instanceof Promise)) throw pending
        return pending
      }
    }
    const pending = read()
    expect(pending).toBeInstanceOf(Promise)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(read()).toBe(pending)
    tamil.resolve([])
    await pending
    expect(read()).toBe('ready')
  } finally {
    vi.unstubAllGlobals()
  }
})
