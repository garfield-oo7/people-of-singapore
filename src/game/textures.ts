import * as THREE from 'three'
import { C } from '@/lib/palette'
import { SIGN_GLYPHS } from './glyphs'

// Painted canvas textures. Flat color fields with soft, hand-made variation —
// never photo textures (design.md §5).

export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function toTex(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

const base = new Map<string, THREE.CanvasTexture>()
function once(key: string, make: () => THREE.CanvasTexture) {
  let t = base.get(key)
  if (!t) {
    t = make()
    base.set(key, t)
  }
  return t
}

/** Clone a shared base texture with its own repeat. */
export function repeated(t: THREE.Texture, rx: number, ry: number) {
  const c = t.clone()
  c.repeat.set(rx, ry)
  c.needsUpdate = true
  return c
}

function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex)
  c.offsetHSL(0, 0, amt)
  return `#${c.getHexString()}`
}

function blotches(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, n: number, alpha: number, size: number) {
  const r = rng(seed)
  for (let i = 0; i < n; i++) {
    const x = r() * w
    const y = r() * h
    const rad = size * (0.4 + r())
    const light = r() > 0.5
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    const col = light ? '255,250,235' : '20,18,30'
    g.addColorStop(0, `rgba(${col},${alpha})`)
    g.addColorStop(1, `rgba(${col},0)`)
    ctx.fillStyle = g
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      ctx.save()
      ctx.translate(ox, oy)
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2)
      ctx.restore()
    }
  }
}

/**
 * Asphalt — one tile covers 10m. One painted surface with only a hint of wear: a few large, faint
 * patches, as many darker as lighter, in the asphalt's own tones (not white and black, which made
 * cloudy blotches). No scribbled cracks; the road's detail is the placed tar patches (Ground.tsx).
 * The material adds a slow world-space variation on top, so the 10m repeat never shows.
 */
export function asphaltTex() {
  return once('asphalt', () => {
    const [c, ctx] = canvas(512, 512)
    ctx.fillStyle = C.ASPHALT
    ctx.fillRect(0, 0, 512, 512)
    const r = rng(3)
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')
    const lighter = rgb(shade(C.ASPHALT, 0.05))
    const darker = rgb(shade(C.ASPHALT, -0.05))
    for (let i = 0; i < 26; i++) {
      const x = r() * 512
      const y = r() * 512
      const rad = 70 + r() * 90
      const col = i % 2 ? lighter : darker
      for (const ox of [-512, 0, 512])
        for (const oy of [-512, 0, 512]) {
          const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad)
          g.addColorStop(0, `rgba(${col},0.35)`)
          g.addColorStop(1, `rgba(${col},0)`)
          ctx.fillStyle = g
          ctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2)
        }
    }
    return toTex(c)
  })
}

/** Sidewalk pavers — one tile covers 1m (2 rows, running bond). */
export function paverTex() {
  return once('paver', () => {
    const S = 256
    const [c, ctx] = canvas(S, S)
    const r = rng(21)
    ctx.fillStyle = shade(C.PAVER, -0.08)
    ctx.fillRect(0, 0, S, S)
    const rows = 2
    const cols = 2
    const rh = S / rows
    const cw = S / cols
    for (let y = 0; y < rows; y++) {
      const off = y % 2 ? cw / 2 : 0
      for (let x = -1; x < cols + 1; x++) {
        ctx.fillStyle = shade(C.PAVER, (r() - 0.5) * 0.05)
        ctx.fillRect(x * cw + off + 3, y * rh + 3, cw - 6, rh - 6)
        ctx.fillStyle = 'rgba(255,255,255,0.08)'
        ctx.fillRect(x * cw + off + 3, y * rh + 3, cw - 6, 4)
      }
    }
    blotches(ctx, S, S, 22, 30, 0.05, 50)
    return toTex(c)
  })
}

/** Park lawn — one tile covers 4m. */
export function grassTex() {
  return once('grass', () => {
    const [c, ctx] = canvas(256, 256)
    ctx.fillStyle = C.GRASS
    ctx.fillRect(0, 0, 256, 256)
    blotches(ctx, 256, 256, 31, 90, 0.09, 40)
    return toTex(c)
  })
}

/** Mangalore clay tiles — one tile covers 2m. */
/** Clay roof tiles in staggered courses, each tile shaded across its curve. */
export function roofTileTex() {
  return once('roof', () => {
    const S = 256
    const T = 32
    const [c, ctx] = canvas(S, S)
    ctx.fillStyle = C.ROOF_TILE
    ctx.fillRect(0, 0, S, S)
    for (let row = 0; row < S / T; row++) {
      const y = row * T
      ctx.fillStyle = 'rgba(255,237,197,0.12)'
      ctx.fillRect(0, y + 3, S, 3)
      ctx.fillStyle = 'rgba(63,31,29,0.32)'
      ctx.fillRect(0, y, S, 2)
      for (let i = -1; i < S / T; i++) {
        const x = i * T + (row % 2 ? T / 2 : 0)
        const tile = ctx.createLinearGradient(x, y, x + T - 1, y)
        tile.addColorStop(0, 'rgba(64,27,24,0.28)')
        tile.addColorStop(0.48, 'rgba(255,204,135,0.14)')
        tile.addColorStop(1, 'rgba(64,27,24,0.16)')
        ctx.fillStyle = tile
        ctx.fillRect(x, y + 2, T, T - 3)
      }
    }
    return toTex(c)
  })
}

/** Rolling shop shutter — horizontal corrugation. */
export function shutterTex() {
  return once('shutter', () => {
    const [c, ctx] = canvas(64, 64)
    for (let i = 0; i < 8; i++) {
      const g = ctx.createLinearGradient(0, i * 8, 0, i * 8 + 8)
      g.addColorStop(0, '#B4BCC4')
      g.addColorStop(0.5, '#98A2AC')
      g.addColorStop(1, '#7D8791')
      ctx.fillStyle = g
      ctx.fillRect(0, i * 8, 64, 8)
    }
    return toTex(c)
  })
}

// ---------------------------------------------------------------------------
// Signboards (Chinese + English, hand-painted)
// ---------------------------------------------------------------------------

export type SignSpec = { title: string; zh?: string; sub?: string; bg: string; fg: string }

export function fontVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'sans-serif'
}

let fontPromise: Promise<void> | null = null
let fontsReady = false

/** The font stack for a sign's second line: Chinese, then Korean and Tamil; each glyph comes from the first face that has it. */
export function scriptFonts() {
  return `${fontVar('--font-zh')}, ${fontVar('--font-ko')}, ${fontVar('--font-ta')}, sans-serif`
}

/**
 * Suspends until the sign fonts are loaded, so canvas text never falls back. The script fonts arrive in
 * unicode-range slices, so this loads the slices for every glyph a sign draws (SIGN_GLYPHS).
 */
export function useFontsReady() {
  if (fontsReady) return
  fontPromise ??= Promise.all([
    document.fonts.load(`italic 800 64px ${fontVar('--font-display')}`, 'ABC'),
    document.fonts.load(`600 64px ${fontVar('--font-body')}`, 'ABC'),
    document.fonts.load(`700 64px ${fontVar('--font-zh')}`, SIGN_GLYPHS.zh),
    document.fonts.load(`600 64px ${fontVar('--font-zh')}`, SIGN_GLYPHS.zh),
    document.fonts.load(`700 64px ${fontVar('--font-ko')}`, SIGN_GLYPHS.ko),
    document.fonts.load(`700 64px ${fontVar('--font-ta')}`, SIGN_GLYPHS.ta),
  ]).then(
    () => {
      fontsReady = true
    },
    () => {
      fontsReady = true
    },
  )
  throw fontPromise
}

export function signTexture(spec: SignSpec, w: number, h: number) {
  let H = 320
  let W = Math.round((H * w) / h)
  if (W > 2048) {
    W = 2048
    H = Math.round((2048 * h) / w)
  }
  const [c, ctx] = canvas(W, H)
  const display = fontVar('--font-display')
  const body = fontVar('--font-body')
  const zh = scriptFonts()

  ctx.fillStyle = spec.bg
  ctx.fillRect(0, 0, W, H)
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, 'rgba(255,255,255,0.10)')
  g.addColorStop(1, 'rgba(0,0,0,0.14)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  const bw = Math.round(H * 0.04)
  ctx.strokeStyle = spec.fg
  ctx.globalAlpha = 0.85
  ctx.lineWidth = bw * 0.6
  ctx.strokeRect(bw * 1.3, bw * 1.3, W - bw * 2.6, H - bw * 2.6)
  ctx.globalAlpha = 1

  type Line = { text: string; font: (s: number) => string; size: number }
  const lines: Line[] = []
  if (spec.zh) lines.push({ text: spec.zh, font: (s) => `700 ${s}px ${zh}`, size: 0.25 })
  lines.push({ text: spec.title, font: (s) => `italic 800 ${s}px ${display}`, size: spec.zh || spec.sub ? 0.36 : 0.56 })
  if (spec.sub) lines.push({ text: spec.sub, font: (s) => `600 ${s}px ${body}`, size: 0.13 })
  const gap = 0.05
  const total = lines.reduce((a, l) => a + l.size, 0) + gap * (lines.length - 1)
  let y = ((1 - total) / 2) * H

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const maxW = W * 0.86
  for (const l of lines) {
    let size = l.size * H
    ctx.font = l.font(size)
    const m = ctx.measureText(l.text).width
    if (m > maxW) {
      size *= maxW / m
      ctx.font = l.font(size)
    }
    const cy = y + (l.size * H) / 2
    ctx.fillStyle = 'rgba(0,0,0,0.2)'
    ctx.fillText(l.text, W / 2 + size * 0.03, cy + size * 0.05)
    ctx.fillStyle = spec.fg
    ctx.fillText(l.text, W / 2, cy)
    y += (l.size + gap) * H
  }

  // painted speckle
  const r = rng(spec.title.length * 131 + W)
  for (let i = 0; i < (W * H) / 900; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(r() * W, r() * H, 2 + r() * 3, 2 + r() * 3)
  }
  return toTex(c, false)
}

// ---------------------------------------------------------------------------
// Ground decals (alpha-tested)
// ---------------------------------------------------------------------------

