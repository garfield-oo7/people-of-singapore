#!/usr/bin/env node
// Screenshots the city at noon and at night and prints its renderer stats: the check after a change,
// and the harness for hillclimbing draw calls and triangles.
//
//   node scripts/shot.mjs <base-url> <out-dir> [--district tanjongpagar] [--times 12:00,20:30] [--query q=high] [--chrome /path/to/chrome]
//
// Needs a running site (`npm run dev`, or `npm start` after `npm run build`). For each time it loads
// /?time=HH:MM&debug, saves the title screen, presses Enter, waits for the intro to fade and for the
// camera and renderer counters to hold still, saves the city, and prints one JSON line. It exits
// non-zero when WebGL is missing, a page throws, the title or HUD text is wrong, or the scene never
// draws or never settles.
//
// The counters move with the adaptive quality level (`quality` in the JSON) and with where the camera
// ends up after the intro. To compare builds, pin the level with --query q=high and compare several
// runs, not one.
//
// Chrome: --chrome, else $CHROME_PATH, else the newest Playwright Chromium in ~/.cache/ms-playwright.
// WebGL runs on SwiftShader, so it works headless with no GPU.
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const TITLE = 'SINGAPORE'
/** The app's default district (DEFAULT_DISTRICT in shared/net/config.ts). Shot with no ?district=, so the default itself is checked. */
const DEFAULT = 'raffles'
/** --district <id> opens /?district=<id>; the HUD must then name it. */
const DISTRICT_HUD = {
  tanjongpagar: 'TANJONG PAGAR', raffles: 'RAFFLES PLACE', marinabay: 'MARINA BAY',
  eastcoastpark: 'EAST COAST PARK', sentosa: 'SENTOSA',
  kampongglam: 'KAMPONG GELAM', joochiat: 'JOO CHIAT', tiongbahru: 'TIONG BAHRU',
}
const VIEWPORT = { width: 1280, height: 800 }
/**
 * Settled: the counters are identical, and the camera moved under CAM_EPS m, over this many newly drawn
 * frames in a row. Counted in frames, not samples: SwiftShader on a busy machine can take seconds per
 * frame, and a scene that has not drawn since the last sample only looks still.
 */
const SETTLE_FRAMES = 6
const SAMPLE_MS = 500
const CAM_EPS = 0.01
const LOAD_TIMEOUT_MS = 180_000
const SETTLE_TIMEOUT_MS = 300_000
/** SwiftShader on a busy machine can take a long time to produce one frame (or finish a fade). */
const SHOT_TIMEOUT_MS = 180_000

function parseArgs(argv) {
  const pos = []
  const opt = { district: DEFAULT, times: '12:00,20:30', query: '', chrome: process.env.CHROME_PATH ?? null }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--district') opt.district = argv[++i]
    else if (argv[i] === '--times') opt.times = argv[++i]
    else if (argv[i] === '--query') opt.query = argv[++i]
    else if (argv[i] === '--chrome') opt.chrome = argv[++i]
    else pos.push(argv[i])
  }
  if (pos.length !== 2 || !(opt.district in DISTRICT_HUD)) {
    console.error('usage: node scripts/shot.mjs <base-url> <out-dir> [--district ID] [--times 12:00,20:30] [--query q=high] [--chrome PATH]')
    process.exit(2)
  }
  return {
    base: pos[0].replace(/\/$/, ''),
    out: resolve(pos[1]),
    district: opt.district,
    times: opt.times.split(','),
    query: opt.query.replace(/^[?&]/, ''),
    chrome: opt.chrome ?? findChrome(),
  }
}

function findChrome() {
  const root = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return null
  const builds = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const b of builds) {
    const exe = join(root, b, 'chrome-linux64/chrome')
    if (existsSync(exe)) return exe
  }
  return null
}

const fail = (msg) => {
  throw new Error(msg)
}

async function shoot(browser, base, out, district, time, query) {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 })
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  try {
    const url = `${base}/?time=${time}&debug${district === DEFAULT ? '' : `&district=${district}`}${query ? `&${query}` : ''}`
    await page.goto(url, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS })

    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas')
      const ctx = c.getContext('webgl2') ?? c.getContext('webgl')
      if (!ctx) return null
      const info = ctx.getExtension('WEBGL_debug_renderer_info')
      return { version: ctx.getParameter(ctx.VERSION), renderer: info ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER) }
    })
    if (!gl) fail('WebGL is unavailable in this browser (tried webgl2 and webgl on SwiftShader)')

    await page.waitForSelector('.intro--ready', { timeout: LOAD_TIMEOUT_MS })
    const tag = time.replace(':', '')
    const titlePng = join(out, `title-${tag}.png`)
    const title = await page.evaluate(() => ({
      kicker: document.querySelector('.intro-kicker')?.textContent?.trim() ?? null,
      h1: document.querySelector('.intro-title h1')?.textContent?.trim() ?? null,
    }))
    await page.screenshot({ path: titlePng, fullPage: true, timeout: SHOT_TIMEOUT_MS })
    if (title.h1 !== TITLE) fail(`title screen says ${JSON.stringify(title.h1)}, expected ${TITLE}`)

    await page.keyboard.press('Enter')
    await page.waitForSelector('.hud-district', { timeout: SHOT_TIMEOUT_MS })
    await page.waitForFunction(() => {
      const intro = document.querySelector('.intro')
      return !intro || getComputedStyle(intro).opacity === '0'
    }, null, { timeout: SHOT_TIMEOUT_MS, polling: 500 })

    const t0 = Date.now()
    let last = null
    let lastCam = null
    let same = 0
    let lastFrame = -1
    let stats = null
    while (Date.now() - t0 < SETTLE_TIMEOUT_MS) {
      await page.waitForTimeout(SAMPLE_MS)
      stats = await page.evaluate(() => {
        const s = window.__renderStats
        return s ? { calls: s.calls, tris: s.tris, geos: s.geos, textures: s.textures, progs: s.progs, cam: [...s.cam], frames: s.frames } : null
      })
      if (!stats || stats.frames === lastFrame) continue // nothing new drawn since the last sample
      lastFrame = stats.frames
      const key = JSON.stringify([stats.calls, stats.tris, stats.geos, stats.textures, stats.progs])
      const still = lastCam && Math.hypot(...stats.cam.map((v, i) => v - lastCam[i])) < CAM_EPS
      same = stats.calls > 0 && key === last && still ? same + 1 : 0
      last = key
      lastCam = stats.cam
      if (same >= SETTLE_FRAMES - 1) break
    }
    const settled = same >= SETTLE_FRAMES - 1
    if (!stats) fail('window.__renderStats never appeared: is ?debug handled (src/game/hud/FrameGraph.tsx)?')
    if (stats.calls === 0) fail('the renderer drew nothing (0 draw calls)')
    if (!settled) fail(`the scene never settled in ${SETTLE_TIMEOUT_MS / 1000} s (last: ${JSON.stringify(stats)})`)

    const cityPng = join(out, `city-${tag}.png`)
    await page.screenshot({ path: cityPng, fullPage: true, timeout: SHOT_TIMEOUT_MS })
    const hud = await page.evaluate(() => ({
      city: document.querySelector('.hud-city')?.textContent?.trim() ?? null,
      district: document.querySelector('.hud-district')?.textContent?.trim() ?? null,
    }))
    const quality = await page.evaluate(() => {
      const m = document.querySelector('.quality-debug')?.textContent?.match(/· Q(\d) ·/)
      return m ? Number(m[1]) : null
    })
    if (hud.district !== DISTRICT_HUD[district]) fail(`HUD shows ${JSON.stringify(hud.district)}, expected ${DISTRICT_HUD[district]}`)
    if (errors.length) fail(`the page threw: ${errors.join(' | ')}`)

    return {
      district,
      time,
      url,
      png: cityPng,
      title_png: titlePng,
      draw_calls: stats.calls,
      triangles: stats.tris,
      geometries: stats.geos,
      textures: stats.textures,
      programs: stats.progs,
      quality,
      settled,
      settle_ms: Date.now() - t0,
      camera: stats.cam.map((v) => Math.round(v * 100) / 100),
      title,
      hud,
      renderer: gl.renderer,
    }
  } finally {
    await page.close()
  }
}

const { base, out, district, times, query, chrome } = parseArgs(process.argv.slice(2))
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
let code = 0
try {
  for (const t of times) {
    try {
      console.log(JSON.stringify(await shoot(browser, base, out, district, t, query)))
    } catch (e) {
      console.error(`shot ${t} FAILED: ${e.message}`)
      code = 1
    }
  }
} finally {
  await browser.close()
}
process.exit(code)
