import * as THREE from 'three'
import { C } from '@/lib/palette'
import { fontVar, rng } from '../textures'

// Painted canvas textures for Singapore forms. White/grey where a vertex colour tints them.

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function tex(c: HTMLCanvasElement, wrap = true, srgb = true) {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

const once = new Map<string, THREE.Texture>()
const memo = (k: string, make: () => THREE.Texture) => {
  let t = once.get(k)
  if (!t) once.set(k, (t = make()))
  return t
}

/** One shophouse bay (2.6 m) in three rows, bottom to top: ground-floor shopfront, upper floor, plain wall. */
export const FACADE_BAY = 2.6
export function facadeTex() {
  return memo('sg-facade', () => {
    const [c, g] = canvas(256, 768)
    const r = rng(7)
    // top row (v 2/3..1): plain wall with soft grime
    g.fillStyle = '#FFFFFF'
    g.fillRect(0, 0, 256, 768)
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(0,0,0,0.035)'
      g.fillRect(r() * 256, r() * 256, 4 + r() * 30, 4 + r() * 60)
    }
    // middle row: an upper-floor bay — pilasters, tall window with open louvred shutters, cornice
    const y = 256
    g.fillStyle = '#E8E4DC'
    g.fillRect(0, y, 18, 256)
    g.fillRect(238, y, 18, 256)
    g.fillStyle = '#D8D2C6'
    g.fillRect(0, y, 256, 16)
    g.fillStyle = '#2F3B4A'
    g.fillRect(88, y + 56, 80, 150)
    g.fillStyle = '#C8C2B6'
    for (let k = 0; k < 12; k++) {
      g.fillRect(52, y + 58 + k * 12, 34, 7)
      g.fillRect(170, y + 58 + k * 12, 34, 7)
    }
    g.fillStyle = '#F6F2EA'
    g.fillRect(80, y + 206, 96, 10)
    g.fillRect(84, y + 40, 88, 12)
    // bottom row: ground floor seen through the five-foot way — dark arcade, shop glow, shutters
    const b = 512
    g.fillStyle = '#E8E4DC'
    g.fillRect(0, b, 256, 256)
    g.fillStyle = '#3A342E'
    g.fillRect(22, b + 40, 212, 216)
    g.fillStyle = '#6C5A48'
    g.fillRect(60, b + 90, 136, 166)
    g.fillStyle = '#9AA0A6'
    for (let k = 0; k < 8; k++) g.fillRect(60, b + 90 + k * 10, 136, 5)
    g.fillStyle = '#F2EEE6'
    g.fillRect(0, b, 256, 34)
    return tex(c)
  })
}

/** HDB / tower facade: 4 bays × 6 storeys (12 m × 18 m), with a matching lit-window mask for the night. */
export const TOWER_TILE: [number, number] = [12, 18]
export function towerTex(lit: boolean) {
  return memo(`sg-tower|${lit}`, () => {
    const [c, g] = canvas(512, 768)
    const r = rng(lit ? 11 : 11)
    g.fillStyle = lit ? '#000000' : '#FFFFFF'
    g.fillRect(0, 0, 512, 768)
    const fh = 128
    for (let f = 0; f < 6; f++) {
      const y = f * fh
      if (!lit) {
        // ledge band + AC ledge shadow
        g.fillStyle = '#DAD5CC'
        g.fillRect(0, y + fh - 14, 512, 14)
        g.fillStyle = 'rgba(0,0,0,0.10)'
        g.fillRect(0, y + fh - 4, 512, 4)
      }
      for (let w = 0; w < 4; w++) {
        const x = w * 128
        const on = r() < 0.38
        const warm = r() < 0.75
        if (lit) {
          if (!on) continue
          g.fillStyle = warm ? '#FFC27A' : '#E4EEF0'
          g.fillRect(x + 28, y + 40, 72, 46)
        } else {
          g.fillStyle = '#E9E4DA'
          g.fillRect(x + 22, y + 34, 84, 58)
          g.fillStyle = '#56728C'
          g.fillRect(x + 28, y + 40, 72, 46)
          g.fillStyle = '#FFFFFF'
          g.fillRect(x + 62, y + 40, 4, 46)
          g.fillStyle = '#A9C1D2'
          g.fillRect(x + 30, y + 42, 28, 7)
          // a laundry pole, the HDB tell
          if (r() < 0.25) {
            g.fillStyle = '#8A8F96'
            g.fillRect(x + 16, y + 100, 100, 3)
            g.fillStyle = ['#E8552E', '#2E6FB7', '#F2C230', '#E59AA6'][Math.floor(r() * 4)]
            g.fillRect(x + 30 + r() * 50, y + 102, 16, 18)
          }
        }
      }
    }
    return tex(c, true, true)
  })
}

/** Timber louvres (grey; the material colour paints them). */
export function louvreTex() {
  return memo('sg-louvre', () => {
    const [c, g] = canvas(64, 128)
    g.fillStyle = '#B8B8B8'
    g.fillRect(0, 0, 64, 128)
    for (let k = 0; k < 16; k++) {
      g.fillStyle = '#FFFFFF'
      g.fillRect(4, k * 8 + 1, 56, 4)
      g.fillStyle = '#8C8C8C'
      g.fillRect(4, k * 8 + 5, 56, 2)
    }
    g.fillStyle = '#FFFFFF'
    g.fillRect(0, 0, 4, 128)
    g.fillRect(60, 0, 4, 128)
    return tex(c)
  })
}

/** Five-foot way floor: Peranakan encaustic tiles, one tile = 0.3 m. */
export function tileTex() {
  return memo('sg-tile', () => {
    const [c, g] = canvas(128, 128)
    g.fillStyle = '#E9E1CF'
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = C.TERRACOTTA
    g.beginPath()
    g.moveTo(64, 10)
    g.lineTo(118, 64)
    g.lineTo(64, 118)
    g.lineTo(10, 64)
    g.closePath()
    g.fill()
    g.fillStyle = '#2F6F84'
    g.beginPath()
    g.arc(64, 64, 22, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#F2D58A'
    for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128]]) {
      g.beginPath()
      g.arc(x, y, 20, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = 'rgba(0,0,0,0.25)'
    g.lineWidth = 2
    g.strokeRect(0, 0, 128, 128)
    return tex(c)
  })
}

/** Storm-drain grating: dark slots in a steel frame, 1 m per tile. */
export function grateTex() {
  return memo('sg-grate', () => {
    const [c, g] = canvas(128, 32)
    g.fillStyle = '#8E949C'
    g.fillRect(0, 0, 128, 32)
    g.fillStyle = '#2B2D33'
    for (let k = 0; k < 14; k++) g.fillRect(4 + k * 9, 5, 5, 22)
    return tex(c)
  })
}

// --- signs: every sign in the district in one atlas ---------------------------------------------

export type SgSign = {
  en: string
  /** Chinese line (also takes Korean / Tamil / Jawi text — any script the system fonts cover) */
  zh?: string
  sub?: string
  bg: string
  fg: string
  /** 'board' painted shop fascia · 'plate' street-name plate · 'light' lightbox */
  style?: 'board' | 'plate' | 'light'
}

const COLS = 4
const ROWS = 24
const CW = 512
const CH = 160
const CJK = "'Noto Sans CJK SC','Noto Sans SC','Noto Serif CJK SC','PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans Tamil','Noto Serif Tamil','Noto Sans KR',sans-serif"

const atlas: { specs: SgSign[]; keys: Map<string, number>; tex: THREE.CanvasTexture | null } = { specs: [], keys: new Map(), tex: null }

/** Reserve a cell for a sign; returns its UV rectangle [u0, v0, u1, v1]. Call before the atlas is drawn. */
export function signCell(s: SgSign): [number, number, number, number] {
  const key = JSON.stringify(s)
  let i = atlas.keys.get(key)
  if (i === undefined) {
    i = atlas.specs.length
    if (i >= COLS * ROWS) i = 0
    else {
      atlas.specs.push(s)
      atlas.keys.set(key, i)
    }
  }
  const col = i % COLS
  const row = Math.floor(i / COLS)
  const u0 = (col * CW + 4) / (COLS * CW)
  const u1 = ((col + 1) * CW - 4) / (COLS * CW)
  const v1 = 1 - (row * CH + 4) / (ROWS * CH)
  const v0 = 1 - ((row + 1) * CH - 4) / (ROWS * CH)
  return [u0, v0, u1, v1]
}

function drawSign(g: CanvasRenderingContext2D, s: SgSign, x: number, y: number) {
  const display = fontVar('--font-display')
  const body = fontVar('--font-body')
  g.save()
  g.translate(x, y)
  g.fillStyle = s.bg
  g.fillRect(0, 0, CW, CH)
  const grad = g.createLinearGradient(0, 0, 0, CH)
  grad.addColorStop(0, 'rgba(255,255,255,0.12)')
  grad.addColorStop(1, 'rgba(0,0,0,0.14)')
  g.fillStyle = grad
  g.fillRect(0, 0, CW, CH)
  if (s.style !== 'light') {
    g.strokeStyle = s.fg
    g.globalAlpha = 0.8
    g.lineWidth = 5
    g.strokeRect(9, 9, CW - 18, CH - 18)
    g.globalAlpha = 1
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const lines: { text: string; font: (n: number) => string; size: number }[] = []
  if (s.zh) lines.push({ text: s.zh, font: (n) => `700 ${n}px ${CJK}`, size: s.style === 'plate' ? 0.3 : 0.4 })
  lines.push({
    text: s.en,
    font: (n) => (s.style === 'plate' ? `600 ${n}px ${body}` : `italic 800 ${n}px ${display}`),
    size: s.zh || s.sub ? 0.32 : 0.52,
  })
  if (s.sub) lines.push({ text: s.sub, font: (n) => `600 ${n}px ${body}`, size: 0.15 })
  const gap = 0.04
  const total = lines.reduce((a, l) => a + l.size, 0) + gap * (lines.length - 1)
  let cy = ((1 - total) / 2) * CH
  for (const l of lines) {
    let size = l.size * CH
    g.font = l.font(size)
    const w = g.measureText(l.text).width
    if (w > CW * 0.88) {
      size *= (CW * 0.88) / w
      g.font = l.font(size)
    }
    const mid = cy + (l.size * CH) / 2
    g.fillStyle = 'rgba(0,0,0,0.22)'
    g.fillText(l.text, CW / 2 + size * 0.03, mid + size * 0.05)
    g.fillStyle = s.fg
    g.fillText(l.text, CW / 2, mid)
    cy += (l.size + gap) * CH
  }
  g.restore()
}

let drawn = 0
/** The atlas texture. Signs reserved after it was first drawn are painted in on the next call. */
export function signAtlas() {
  if (!atlas.tex) atlas.tex = tex(canvas(COLS * CW, ROWS * CH)[0], false)
  if (drawn < atlas.specs.length) {
    const g = (atlas.tex.image as HTMLCanvasElement).getContext('2d')!
    for (; drawn < atlas.specs.length; drawn++) drawSign(g, atlas.specs[drawn], (drawn % COLS) * CW, Math.floor(drawn / COLS) * CH)
    atlas.tex.needsUpdate = true
  }
  return atlas.tex
}
