import { create } from 'zustand'

// Device profile + adaptive render quality (CLAUDE.md Phase 6B).
// Phones START at high quality; a frame-rate monitor steps down only if this
// particular phone can't keep up, and back up when it can.

const hasWindow = typeof window !== 'undefined'

export const isTouch =
  hasWindow && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0)

/** Phones and small tablets. */
export const isPhone = hasWindow && isTouch && Math.min(window.innerWidth, window.innerHeight) < 820
/** iPads and other large touch screens: mobile GPUs driving a lot of pixels. */
export const isTablet = isTouch && !isPhone

export const freePointerLook = hasWindow && /^Mac/.test(navigator.platform)

/** 2 = high · 1 = medium · 0 = low */
export type Level = 0 | 1 | 2

// Touch devices (phones AND tablets) run mobile GPUs: no screen-space AO, and
// resolution is set by a PIXEL BUDGET, not a fixed ratio — a phone stays at a crisp
// 2x while an iPad's much bigger screen gets a ratio that costs about the same.
type Profile = { dpr: number; pixels: number; ao: 'medium' | 'performance' | null }
const PROFILE: Record<Level, Profile> = isTouch
  ? {
      2: { dpr: 2, pixels: 2.6e6, ao: null },
      1: { dpr: 1.75, pixels: 2.0e6, ao: null },
      0: { dpr: 1.5, pixels: 1.5e6, ao: null },
    }
  : {
      2: { dpr: 1.75, pixels: 2560 * 1440, ao: 'medium' },
      1: { dpr: 1.5, pixels: 2240 * 1260, ao: 'performance' },
      0: { dpr: 1.25, pixels: 1600 * 900, ao: null },
    }

const params = hasWindow ? new URLSearchParams(window.location.search) : null
/** ?q=high|medium|low pins the quality level (adaptive stepping off). */
const preset = params?.get('q')
const pinned = preset === 'high' ? 2 : preset === 'medium' ? 1 : preset === 'low' ? 0 : undefined
export const qualityPinned = pinned !== undefined
/** Diagnostic URL switches, e.g. ?shadows=off|static, ?post=off|nobloom|nosmaa. */
export const flag = (k: string) => params?.get(k) ?? null

/** ?debug shows the live quality readout, the frame graph and the STATS panel. */
export const showQualityDebug = !!params?.has('debug')

const localhost = hasWindow && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)
/**
 * window.__dob hooks for scripted captures (scene, gl, camera, position, teleport, camera override): always in
 * `next dev`, and with ?perf on localhost in a production build, so the perf pass can measure `npm start`.
 */
export const perfHooks = process.env.NODE_ENV !== 'production' || (localhost && !!params?.has('perf'))
/**
 * Renderer counters on window.__renderStats and window.__budget with ?debug, ?perf or ?budget.
 */
export const rendererCounters = showQualityDebug || !!params?.has('perf') || !!params?.has('budget')

type QualityState = {
  level: Level
  fps: number
  /** Pinned by URL or already at the only sustainable level. */
  locked: boolean
  /** Lowest level reached so far this session. */
  low: Level
  step: (d: 1 | -1) => void
  ceiling: Level
  setFps: (f: number) => void
}

// When even the high tier is at most half the viewport width, start without AO.
// This avoids two expensive resizes on entry. A smooth walk can still raise quality.
const largeDesktop = hasWindow && !isTouch && window.innerWidth * window.innerHeight >= 4 * PROFILE[2].pixels
const initialLevel = pinned ?? (largeDesktop ? 0 : 2)

export const useQuality = create<QualityState>((set, get) => ({
  level: initialLevel,
  fps: 0,
  locked: qualityPinned,
  ceiling: 2,
  low: initialLevel,
  step: (d) => {
    const { level, low, ceiling, locked } = get()
    if (locked) return
    const next = Math.max(0, Math.min(ceiling, level + d)) as Level
    if (next === level) return
    // If a recovery failed, don't keep trying it. A heavier district can still step down.
    const limit = d < 0 && level > low ? next : ceiling
    set({ level: next, low: Math.min(low, next) as Level, ceiling: limit, locked: limit === 0 })
  },
  setFps: (fps) => set({ fps }),
}))

export function profile(level: Level) {
  const p = PROFILE[level]
  const css = hasWindow ? window.innerWidth * window.innerHeight : 1
  const deviceDpr = hasWindow ? window.devicePixelRatio || 1 : 1
  // Only the 3D canvas scales below CSS resolution. Keep ?q=high for full-size desktop captures.
  const budget = !isTouch && pinned === 2 ? Infinity : Math.sqrt(p.pixels / css)
  return { dpr: Math.min(deviceDpr, p.dpr, budget), ao: p.ao }
}

/** Fixed per device (changing these at runtime would rebuild every shadow / pass). */
export const quality = {
  shadowMap: isTouch ? 1024 : 4096,
}

if (hasWindow && isTouch) document.documentElement.classList.add('touch')

// iPhone Home Screen web app: iOS lays the page out a status bar short of the screen's bottom, so the
// world stopped above a dark band. The canvas is sized to the whole screen instead (HUD stays put).
if (hasWindow && isTouch && (navigator as Navigator & { standalone?: boolean }).standalone === true) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const portrait = window.matchMedia('(orientation: portrait)').matches
    const long = Math.max(screen.width, screen.height)
    const short = Math.min(screen.width, screen.height)
    root.style.setProperty('--app-h', `${Math.max(window.innerHeight, portrait ? long : short)}px`)
  }
  fit()
  window.addEventListener('resize', fit)
  window.addEventListener('orientationchange', () => setTimeout(fit, 300))
}

/** ?debug: live switches, to measure what each stage costs on a real device. */
export type DebugToggles = { shadows: boolean; bloom: boolean }
export const useDebugToggles = create<DebugToggles & { toggle: (k: keyof DebugToggles) => void }>((set, get) => ({
  shadows: true,
  bloom: true,
  toggle: (k) => set({ [k]: !get()[k] } as Partial<DebugToggles>),
}))
