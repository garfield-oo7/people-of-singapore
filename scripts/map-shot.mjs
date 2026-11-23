#!/usr/bin/env node
// Drives the city map in the real app and screenshots each step: the minimap in the HUD, the map opened with
// M (while it pulls out, then settled), zoomed in, a place and a person selected, WALK TO the portal, a trip's
// route on the minimap and the map, and the phone layout.
//
//   node scripts/map-shot.mjs <base-url> <out-dir> [--district raffles,tanjongpagar] [--chrome /path/to/chrome]
//
// Needs `npm run dev`: it uses the development-only hooks window.__map, __route, __net, __bodies and __player
// (src/game/map/state.ts, src/game/net/useNet.ts). Prints one JSON line per step and exits non-zero on a page
// error or a step that never happens.
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const TIMEOUT = 240_000
/** SwiftShader draws the city behind the map at seconds per frame, so Playwright's wait-until-stable never ends: click map buttons straight away. */
const NOW = { force: true, timeout: TIMEOUT }
/** CSS entrance animations (0.2 to 0.4 s) finish before a screenshot. */
const ANIM_MS = 900

const args = process.argv.slice(2)
const opt = { districts: ['raffles', 'tanjongpagar'], chrome: process.env.CHROME_PATH ?? null }
const pos = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--district') opt.districts = args[++i].split(',')
  else if (args[i] === '--chrome') opt.chrome = args[++i]
  else pos.push(args[i])
}
if (pos.length !== 2) {
  console.error('usage: node scripts/map-shot.mjs <base-url> <out-dir> [--district raffles,tanjongpagar] [--chrome PATH]')
  process.exit(2)
}
const base = pos[0].replace(/\/$/, '')
const out = resolve(pos[1])
mkdirSync(out, { recursive: true })

/** The newest Playwright Chromium in ~/.cache/ms-playwright (as scripts/shot.mjs). */
function findChrome() {
  const root = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return null
  for (const b of readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
    const exe = join(root, b, 'chrome-linux64/chrome')
    if (existsSync(exe)) return exe
  }
  return null
}

const log = (o) => console.log(JSON.stringify(o))

/** Open the city on the title screen, press Enter, and wait for the intro to fade. Returns the page's error list. */
async function enter(page, district) {
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  await page.goto(`${base}/?time=12:00&district=${district}`, { waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: TIMEOUT })
  await page.waitForFunction(() => !document.querySelector('.intro') || getComputedStyle(document.querySelector('.intro')).opacity === '0', null, {
    timeout: TIMEOUT,
    polling: 500,
  })
  return errors
}

const shooter = (page, prefix) => async (name) => {
  const path = join(out, `${prefix}-${name}.png`)
  await page.screenshot({ path, timeout: TIMEOUT })
  log({ shot: path })
}

/** The opening zoom has finished and the names show. */
const settled = (page) => page.waitForSelector('.map-stage:not([data-landing])', { timeout: TIMEOUT })

/** Mark the resident nearest you live, so the map shows a person to pick. */
const markLive = (page) =>
  page.evaluate(() => {
    const me = window.__player.pos
    const [id] = [...window.__bodies.entries()]
      .filter(([id]) => id !== 'portal')
      .sort(([, a], [, b]) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]
    window.__net.setState({ live: new Set([id]) })
    return id
  })

async function desktop(browser, d) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  const errors = await enter(page, d)
  const shot = shooter(page, d)
  log({ district: d, live: await markLive(page) })
  await page.waitForTimeout(1500)
  await shot('01-hud-minimap')

  // entering the city locks the pointer, so on a desktop M opens the map (phone() taps the minimap)
  await page.keyboard.press('KeyM')
  await page.waitForSelector('.map-card', { timeout: TIMEOUT })
  await shot('02-map-landing')
  await settled(page)
  await page.waitForTimeout(ANIM_MS)
  await shot('03-map-all')

  const zoomIn = page.locator('.map-tool[aria-label="Zoom in"]')
  await zoomIn.click(NOW)
  await zoomIn.click(NOW)
  await page.waitForTimeout(1500)
  await shot('04-map-zoomed')

  // a walkable place with its name showing
  const place = page.locator('.map-place:not(.map-place--portal):not(.map-place--away):not(.map-place--dot)').first()
  log({ district: d, place: await place.getAttribute('aria-label') })
  await place.click(NOW)
  await page.waitForSelector('.map-sel .map-go', { timeout: TIMEOUT })
  await page.waitForTimeout(ANIM_MS)
  await shot('05-place-selected')

  await page.keyboard.press('Escape') // clears the selection, keeps the map
  if ((await page.locator('.map-sel').count()) || !(await page.locator('.map-card').count())) throw new Error(`${d}: Esc should clear the selection first`)

  // WALK TO a place closes the map and calls goTo (places start walking once the travel builder fills goTo)
  await place.click(NOW)
  await page.locator('.map-go').click(NOW)
  await page.waitForSelector('.map-card', { state: 'detached', timeout: TIMEOUT })
  log({ district: d, walkTo: 'place', mapClosed: true })
  // closing handed the mouse back to the camera (pointer lock), so clicks go to the world now: M reopens it
  await page.keyboard.press('KeyM')
  await settled(page)
  await page.locator('.map-tool[aria-label="Centre on you"]').click(NOW)
  await page.waitForTimeout(1500)
  const person = page.locator('.map-person').first()
  if (await person.count()) {
    await person.click(NOW)
    await page.waitForSelector('.map-sel .pp-btn', { timeout: TIMEOUT })
    await page.waitForTimeout(ANIM_MS)
    await shot('06-person-selected')
    await page.keyboard.press('Escape')
  } else log({ district: d, warn: 'no live person on the map' })

  await page.locator('.map-tool[aria-label="The whole district"]').click(NOW)
  await page.waitForTimeout(1500)
  await page.locator('.map-place--portal').click(NOW)
  await page.waitForSelector('.map-sel .map-go', { timeout: TIMEOUT })
  await page.waitForTimeout(ANIM_MS)
  await shot('07-portal-selected')
  await page.locator('.map-go').click(NOW)
  await page.waitForSelector('.map-card', { state: 'detached', timeout: TIMEOUT })
  await page.waitForSelector('.tracker', { timeout: TIMEOUT })
  await page.waitForTimeout(800)
  await shot('08-walk-to-portal')
  log({ district: d, tracker: (await page.locator('.tracker').innerText()).replace(/\s+/g, ' ') })

  if (errors.length) throw new Error(`${d}: page errors: ${errors.join(' | ')}`)
  await page.close()
}

/** A trip as the travel flow will write it (useRoute): a path from you that bends round a corner to a point off the minimap. */
async function trip(browser, d) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  const errors = await enter(page, d)
  const shot = shooter(page, d)
  await page.evaluate(() => {
    const { x, z } = window.__player.pos
    const at = [x + 34, z - 70]
    window.__route.setState({ target: { kind: 'portal' }, points: [[x, z], [x, z - 40], [x + 34, z - 40], at], at })
  })
  // the minimap paints every other frame and frames here take seconds: wait for a few to be drawn
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 4 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  await shot('09-minimap-route')
  await page.keyboard.press('KeyM')
  await settled(page)
  await page.waitForTimeout(ANIM_MS)
  await shot('10-map-route-ring')
  await page.keyboard.press('KeyM')
  await page.waitForSelector('.map-card', { state: 'detached', timeout: TIMEOUT })
  if (errors.length) throw new Error(`${d}: page errors: ${errors.join(' | ')}`)
  await page.close()
}

async function phone(browser, d) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  const errors = await enter(page, d)
  const shot = shooter(page, `${d}-phone`)
  await page.waitForTimeout(1500)
  await shot('01-hud')
  // tapping the minimap opens the map; the ESC button closes it; the MAP button opens it again
  await page.locator('.mm').tap(NOW)
  await settled(page)
  await page.locator('.map-close').tap(NOW)
  await page.waitForSelector('.map-card', { state: 'detached', timeout: TIMEOUT })
  await page.locator('.touch-map').tap(NOW)
  await settled(page)
  await page.waitForTimeout(ANIM_MS)
  await shot('02-map')
  await page.locator('.map-place--portal').tap(NOW)
  await page.waitForSelector('.map-sel .map-go', { timeout: TIMEOUT })
  await page.waitForTimeout(ANIM_MS)
  await shot('03-selected')
  if (errors.length) throw new Error(`${d} phone: page errors: ${errors.join(' | ')}`)
  await ctx.close()
}

const browser = await chromium.launch({
  headless: true,
  executablePath: opt.chrome ?? findChrome() ?? undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
try {
  for (const d of opt.districts) {
    await desktop(browser, d)
    await trip(browser, d)
    await phone(browser, d)
  }
} finally {
  await browser.close()
}
