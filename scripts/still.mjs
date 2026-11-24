#!/usr/bin/env node
// Renders the still behind the graphics fallback card (hud/BootCheck.tsx): Raffles Place from the centre path,
// looking down the park at the Exit B pavilion between the towers, with every overlay hidden, encoded as WebP by
// the browser. Rerun it when the city changes. The camera is pinned with the ?perf hooks (window.__dob), which a
// production build serves on localhost only.
//
//   node scripts/still.mjs <base-url> [--time 17:30] [--out public/ui/raffles-still.webp] [--chrome PATH]
//
// Needs a running site on localhost (`npm start` after `npm run build` is much faster than `npm run dev`).
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const VIEWPORT = { width: 1600, height: 1000 }
/** Frames drawn after the title is ready, so textures and the merged city are on screen. */
const SETTLE_FRAMES = 40
/** Camera position and the point it looks at, in Raffles Place metres. */
const VIEW = { pos: [-2, 1.8, 24], at: [-2, 16, -40] }
const QUALITY = 0.82
const TIMEOUT_MS = 300_000

const argv = process.argv.slice(2)
const option = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback)
const base = argv[0]?.replace(/\/$/, '')
if (!base || base.startsWith('--')) {
  console.error('usage: node scripts/still.mjs <base-url> [--time 17:30] [--out public/ui/raffles-still.webp] [--chrome PATH]')
  process.exit(2)
}
const time = option('--time', '17:30')
const out = resolve(option('--out', 'public/ui/raffles-still.webp'))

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

const chrome = option('--chrome', process.env.CHROME_PATH ?? findChrome())
const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 })
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  await page.goto(`${base}/?time=${time}&q=high&debug&perf`, { waitUntil: 'load', timeout: TIMEOUT_MS })
  await page.waitForSelector('.intro--ready', { timeout: TIMEOUT_MS })
  await page.evaluate((v) => window.__dob.camOverride(v.pos, v.at), VIEW)
  const start = await page.evaluate(() => window.__renderStats.frames)
  await page.waitForFunction((n) => window.__renderStats.frames >= n, start + SETTLE_FRAMES, {
    timeout: TIMEOUT_MS,
    polling: 500,
  })
  // the Canvas is the first child of .game-root; everything after it is HUD
  await page.addStyleTag({ content: '.game-root > :not(:first-child) { visibility: hidden !important; }' })
  await page.waitForTimeout(1000)
  const png = await page.screenshot({ timeout: TIMEOUT_MS })
  const webp = await page.evaluate(
    async ({ b64, quality }) => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      c.getContext('2d').drawImage(img, 0, 0)
      return c.toDataURL('image/webp', quality).split(',')[1]
    },
    { b64: png.toString('base64'), quality: QUALITY },
  )
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, Buffer.from(webp, 'base64'))
  console.log(JSON.stringify({ out, time, bytes: Buffer.from(webp, 'base64').length }))
} finally {
  await browser.close()
}
