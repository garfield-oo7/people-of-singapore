import { createElement, type PropsWithChildren } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { missingSignCharacters } from '../../../scripts/fonts/sign-coverage'
import { paintedGlyphs, useFontsReady } from '../signFonts'
import { EastCoastParkWorld } from './eastcoastpark/World'
import { MarinaBayWorld } from './marinabay/World'
import { RafflesWorld } from './raffles/World'
import { KampongGlamWorld } from './kampongglam/World'
import { JooChiatWorld } from './joochiat/World'
import { TiongBahruWorld } from './tiongbahru/World'
import { SentosaWorld } from './sentosa/World'
import { TanjongPagarWorld } from './tanjongpagar/World'

vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
vi.mock('@react-three/fiber', () => ({ useFrame: () => {}, useThree: () => ({}) }))
vi.mock('@react-three/drei', () => ({ Html: () => null }))
vi.mock('./marinabay/Merlion', () => ({ Merlion: () => null }))
vi.mock('./marinabay/merlionModels', () => ({ statueFile: 'statue', cubFile: 'cub' }))

// Render scene components and their children, without constructing Three host nodes or a WebGL context.
vi.mock('react/jsx-runtime', async importOriginal => {
  const runtime = await importOriginal<typeof import('react/jsx-runtime')>()
  const childTree: typeof runtime.jsx = (type, props, key) => typeof type === 'string'
    ? runtime.jsx(runtime.Fragment, { children: (props as PropsWithChildren).children }, key)
    : runtime.jsx(type, props, key)
  return { ...runtime, jsx: childTree, jsxs: childTree }
})

it('covers the resolved strings passed to canvas text painting on every district landing', async () => {
  const painted = new Map<string, Set<string>>()
  const gradient = () => ({ addColorStop() {} })
  function canvas() {
    const methods = {
      font: '',
      fillText(text: string) {
        const lines = painted.get(this.font) ?? new Set<string>()
        lines.add(text)
        painted.set(this.font, lines)
      },
      measureText: (text: string) => ({ width: text.length * 12 }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createLinearGradient: gradient,
      createRadialGradient: gradient,
    }
    const context = new Proxy(methods, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) })
    return { width: 0, height: 0, getContext: () => context }
  }
  vi.stubGlobal('document', { createElement: canvas, documentElement: {}, fonts: { load: async () => [] } })
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => 'Barlow' }))
  try {
    try {
      useFontsReady()
    } catch (pending) {
      if (!(pending instanceof Promise)) throw pending
      await pending
    }
    for (const world of [RafflesWorld, TanjongPagarWorld, MarinaBayWorld, EastCoastParkWorld, SentosaWorld, KampongGlamWorld, JooChiatWorld, TiongBahruWorld]) {
      renderToStaticMarkup(createElement(world))
      await Promise.resolve() // the atlas batches its canvas draws in a microtask
    }
    const lines = [...painted].flatMap(([font, texts]) => [...texts].map(text => ({ font, text })))
    expect(lines.some(line => line.text === 'NOTICE BOARD')).toBe(true)
    expect(lines.some(line => line.text.includes('鱼尾狮') && /px\s+"SG Sign /.test(line.font))).toBe(true)
    expect(lines.some(line => line.text.includes(' · '))).toBe(true)
    for (const { font, text } of lines) {
      const scriptLine = /px\s+"SG Sign /.test(font)
      const needed = [...text].filter(ch => scriptLine ? ch.codePointAt(0)! > 126 : /[\p{Script=Han}\p{Script=Hangul}\p{Script=Tamil}←→↓]/u.test(ch))
      expect(needed.filter(ch => !paintedGlyphs.includes(ch)), 'Preload the sign characters for ' + text).toEqual([])
      expect(missingSignCharacters(text, scriptLine), text + ' in ' + font).toEqual([])
    }
  } finally {
    vi.unstubAllGlobals()
  }
}, 30_000)
