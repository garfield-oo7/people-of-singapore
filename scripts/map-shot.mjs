#!/usr/bin/env node
// Drives the city map in the real app and screenshots each step: the minimap in the HUD, the map opened with
// M (while it pulls out, then settled), zoomed in and out, a place and a person selected, WALK TO the portal, a
// trip's route on the minimap and the map, and the phone layout with a pinch. Between shots it checks the rules
// in the page: names never overlap, wheel/drag/pinch move the map, the ways in and out, and the keys.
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

/** No two name pills on screen overlap, and none sits under the zoom buttons. */
async function namesClear(page, where) {
  const r = await page.evaluate(() => {
    const tools = document.querySelector('.map-tools').getBoundingClientRect()
    const rs = [...document.querySelectorAll('.map-place span')].map((s) => ({ t: s.textContent, r: s.getBoundingClientRect() }))
    const hit = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5
    const bad = []
    rs.forEach((a, i) => rs.slice(i + 1).forEach((b) => hit(a.r, b.r) && bad.push(`${a.t} / ${b.t}`)))
    rs.forEach((a) => hit(a.r, tools) && bad.push(`${a.t} / zoom buttons`))
    return { names: rs.length, bad }
  })
  log({ where, names: r.names, overlaps: r.bad.length })
  if (r.bad.length) throw new Error(`${where}: names overlap: ${r.bad.slice(0, 4).join('; ')}`)
}

/** Where your arrow is on the board (always drawn, even off the edge): it moves when the map pans or zooms. */
const youAt = (page) => page.evaluate(() => { const s = document.querySelector('.map-you').style; return [parseFloat(s.left), parseFloat(s.top)] })
const moved = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 5

/** A point on the bare board (no pin, name or button under it). */
const bareBoard = (page) =>
  page.evaluate(() => {
    const st = document.querySelector('.map-stage').getBoundingClientRect()
    for (let y = st.top + 40; y < st.bottom - 40; y += 17)
      for (let x = st.left + 40; x < st.right - 90; x += 17) if (document.elementFromPoint(x, y)?.classList.contains('map-canvas')) return [x, y]
    return null
  })

const drag = async (page, [x, y], dx, dy) => {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 4; i++) await page.mouse.move(x + (dx * i) / 4, y + (dy * i) / 4)
  await page.mouse.up()
}

/** The rules round the map, each checked in the page: gestures, ways in and out, and the keys. */
async function rules(browser, d) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  const errors = await enter(page, d)
  const ok = (rule, pass, extra = {}) => {
    log({ district: d, rule, pass, ...extra })
    if (!pass) throw new Error(`${d}: ${rule} failed`)
  }
  const open = () => page.locator('.map-card').count()
  const quiet = () => page.waitForTimeout(1200)

  await page.keyboard.press('KeyM')
  await settled(page)
  await page.waitForTimeout(ANIM_MS)
  const cjk = await page.evaluate(() => {
    const s = [...document.querySelectorAll('.map-place span')].find((e) => /[\u2e80-\u9fff\uac00-\ud7af]/.test(e.textContent))
    const faces = [...document.fonts].filter((f) => /Noto/i.test(f.family) && f.status === 'loaded').map((f) => f.family)
    return { name: s?.textContent ?? null, stack: s ? getComputedStyle(s).fontFamily : null, notoLoaded: [...new Set(faces)] }
  })
  log({ district: d, cjk })
  await namesClear(page, `${d} ALL`)

  let before = await youAt(page)
  const [sx, sy] = await bareBoard(page)
  await page.mouse.move(sx, sy)
  await page.mouse.wheel(0, -300)
  await quiet()
  ok('wheel zooms', moved(before, await youAt(page)))
  await namesClear(page, `${d} wheel-zoomed`)

  before = await youAt(page)
  await drag(page, (await bareBoard(page)) ?? [sx, sy], 80, 50)
  await quiet()
  ok('drag on the board pans', moved(before, await youAt(page)))

  const pill = await page.evaluate(() => {
    const s = document.querySelector('.map-place:not(.map-place--portal) span')
    const r = s.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  })
  before = await youAt(page)
  await drag(page, pill, -70, 40)
  await quiet()
  ok('drag that starts on a name pans and selects nothing', moved(before, await youAt(page)) && !(await page.evaluate(() => window.__map.getState().sel)))

  await page.mouse.click(6, 6)
  await quiet()
  ok('a click outside the card closes the map', !(await open()))

  await page.keyboard.press('KeyM')
  await settled(page)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1500)
  ok('Esc with nothing selected closes the map and does not pause', !(await open()) && !(await page.evaluate(() => window.__game.getState().paused)))

  await page.evaluate(() => window.__game.getState().setPaused(true))
  await page.locator('.pause-row', { hasText: /^MAP/ }).click(NOW)
  await settled(page)
  ok("the pause menu's MAP opens the map", (await open()) > 0 && !(await page.evaluate(() => window.__game.getState().paused)))
  await page.locator('.map-close').click(NOW)
  await quiet()

  const muted = () => page.evaluate(() => JSON.parse(localStorage.getItem('dob.audio') || '{}').muted ?? false)
  const m0 = await muted()
  await page.keyboard.press('Shift+KeyM')
  await quiet()
  ok('Shift+M mutes and leaves the map shut', (await muted()) !== m0 && !(await open()))
  await page.keyboard.press('Shift+KeyM')
  await page.keyboard.press('KeyM')
  await quiet()
  ok('plain M opens the map and leaves the sound alone', (await open()) > 0 && (await muted()) === m0)
  await page.keyboard.press('KeyM')
  await quiet()

  await page.evaluate(() => window.__game.getState().track('portal'))
  await page.keyboard.press('KeyM')
  await quiet()
  ok('M does nothing while the camera flies to a target', !(await open()))
  await page.evaluate(() => window.__game.getState().stopTracking())

  if (errors.length) throw new Error(`${d} rules: page errors: ${errors.join(' | ')}`)
  await page.close()
}

async function desktop(browser, d) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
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
  await namesClear(page, `${d} ALL`)

  const zoomIn = page.locator('.map-tool[aria-label="Zoom in"]')
  await zoomIn.click(NOW)
  await zoomIn.click(NOW)
  await page.waitForTimeout(1500)
  await shot('04-map-zoomed')
  await namesClear(page, `${d} zoomed in`)
  // and right out: every place OSM names round the window, the ones you can't walk to dimmed
  const zoomOut = page.locator('.map-tool[aria-label="Zoom out"]')
  for (let i = 0; i < 5; i++) await zoomOut.click(NOW)
  await page.waitForTimeout(1500)
  await shot('04b-map-zoomed-out')
  await namesClear(page, `${d} zoomed out`)
  await page.locator('.map-tool[aria-label="The whole district"]').click(NOW)
  await page.waitForTimeout(1500)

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
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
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
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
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
  await namesClear(page, `${d} phone`)
  // two fingers apart zoom in (CDP touch, as a phone sends it)
  const before = await youAt(page)
  const cdp = await ctx.newCDPSession(page)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
  await touch('touchStart', [[170, 600], [220, 600]])
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[170 - i * 14, 600], [220 + i * 14, 600]])
  await touch('touchEnd', [])
  await page.waitForTimeout(1200)
  const after = await youAt(page)
  log({ district: d, rule: 'pinch zooms', pass: moved(before, after) })
  if (!moved(before, after)) throw new Error(`${d}: pinch did not zoom`)
  await shot('02b-pinched')
  await page.locator('.map-tool[aria-label="The whole district"]').tap(NOW)
  await page.waitForTimeout(1500)
  if (d === 'marinabay') {
    const museum = page.getByRole('button', { name: 'ArtScience Museum', exact: true })
    await museum.locator('span').tap({ timeout: TIMEOUT })
    await page.waitForFunction(() => document.querySelector('.map-sel-name')?.textContent === 'ArtScience Museum')
  }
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
    await rules(browser, d)
    await trip(browser, d)
    await phone(browser, d)
  }
} finally {
  await browser.close()
}
