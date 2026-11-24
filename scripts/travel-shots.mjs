#!/usr/bin/env node
// Screenshots each walk-to stage as it really looks, for review: SwiftShader can take seconds per frame,
// so the timing proof (scripts/travel-proof.mjs) can't promise a screenshot lands inside a 1.6 s hold
// or a 2.2 s FOUND. Here the page pins those two stages while the shot is taken: when the stage flips,
// its clock (trackT0) is set far ahead so it reads as not started (the hold's orbit sits at its start),
// then it is released. Re-pinning on a timer doesn't work: one frame can take longer than the hold.
// The fly-over can't be pinned (its arc is driven by that clock), so its shot is taken as soon as the
// trip starts.
//
//   node scripts/travel-shots.mjs <dev-base-url> <out-dir> [--chrome PATH]
//
// Shoots Raffles Place's hand-placed MRT Exit B and Chevron House (an OSM place inside a tower) at fly,
// hold and found, a person (hold, found), a phone-width hold with the long Exit B name, and checks that
// a seated player picking a place stands up and walks (sitting, parity/sit).
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const WAIT_MS = 900_000
const args = process.argv.slice(2)
const ci = args.indexOf('--chrome')
const chrome = ci >= 0 ? args.splice(ci, 2)[1] : (process.env.CHROME_PATH ?? findChrome())
if (args.length !== 2) {
  console.error('usage: node scripts/travel-shots.mjs <dev-base-url> <out-dir> [--chrome PATH]')
  process.exit(2)
}
const base = args[0].replace(/\/$/, '')
const out = resolve(args[1])
mkdirSync(out, { recursive: true })

function findChrome() {
  const root = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return null
  const builds = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const b of builds) if (existsSync(join(root, b, 'chrome-linux64/chrome'))) return join(root, b, 'chrome-linux64/chrome')
  return null
}

const fail = (msg) => {
  throw new Error(msg)
}

async function open(browser, opts) {
  const page = await browser.newPage(opts)
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  page.setDefaultTimeout(WAIT_MS)
  await page.goto(`${base}/?time=12:00&q=low`, { waitUntil: 'load', timeout: 300_000 })
  await page.waitForSelector('.intro--ready', { timeout: 300_000 })
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => window.__game?.getState().phase === 'play' && window.__dob && window.__travel, null, { polling: 200 })
  await page.waitForFunction(() => {
    const intro = document.querySelector('.intro')
    return !intro || getComputedStyle(intro).opacity === '0'
  }, null, { polling: 500 })
  // pin hold and FOUND the moment they start: their clock is set far ahead, so it reads as not started
  await page.evaluate(() => {
    window.__game.subscribe((s, p) => {
      if (!window.__noPin && s.trackStage !== p.trackStage && (s.trackStage === 'hold' || s.trackStage === 'found')) window.__game.setState({ trackT0: performance.now() + 1e7 })
    })
  })
  return page
}

const stageOf = (page) => page.evaluate(() => window.__game.getState().trackStage)
const release = (page) => page.evaluate(() => window.__game.setState({ trackT0: performance.now() }))

async function shot(page, name) {
  const stage = await stageOf(page)
  const banner = await page.evaluate(() => document.querySelector('.tracker')?.textContent?.replace(/\s+/g, ' ').trim() ?? null)
  const png = join(out, `${name}.png`)
  await page.screenshot({ path: png, timeout: 120_000, animations: 'disabled' })
  console.log(JSON.stringify({ name, stage, banner, png }))
}

/** Waits for a pinned stage, lets the camera settle on it, shoots, releases it. */
async function pinned(page, stage, name) {
  await page.waitForFunction((s) => window.__game.getState().trackStage === s, stage, { polling: 50 })
  await page.waitForTimeout(5000)
  await shot(page, name)
  await release(page)
}

const place = (page, id) =>
  page.evaluate((id) => window.__travel.places('raffles').find((q) => q.id === id) ?? null, id)

async function trip(page, target, name, stages = ['fly', 'hold', 'found']) {
  await page.evaluate((t) => window.__travel.goTo(t), target)
  if (stages.includes('fly')) await shot(page, `${name}-fly`)
  for (const s of stages.filter((s) => s !== 'fly')) await pinned(page, s, `${name}-${s}`)
  await page.waitForFunction(() => !window.__game.getState().trip, null, { polling: 200 })
}

const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
let code = 0
try {
  const page = await open(browser, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  const teleport = (x, z, yaw) => page.evaluate(([x, z, yaw]) => window.__dob.teleport(x, z, yaw), [x, z, yaw])
  const exitB = (await place(page, 'hand:raffles-mrt-b')) ?? fail('no hand:raffles-mrt-b')
  const tower = (await place(page, 'osm:w106193388')) ?? fail('no Chevron House')

  await teleport(-2, -12, 0)
  await page.waitForTimeout(2000)
  await trip(page, { kind: 'place', place: exitB }, 'exitb')

  await teleport(18.9, 18.9, -2.3)
  await page.waitForTimeout(2000)
  await trip(page, { kind: 'place', place: tower }, 'tower')

  // a person: start 8 m from wherever Marcus is standing, on open ground
  const near = await page.evaluate(() => {
    const b = window.__bodies.get('marcus')
    return b && window.__travel.approach('raffles', b.x + 8, b.z)
  })
  if (!near) fail('Marcus is not in Raffles Place')
  await teleport(near[0], near[1], Math.PI / 2)
  await page.waitForTimeout(2000)
  await trip(page, { kind: 'person', id: 'marcus' }, 'person', ['hold', 'found'])

  // seated → pick a place → stands up and walks there (stages run on their own clock here)
  await page.evaluate(() => (window.__noPin = true))
  const seat = await page.evaluate(() => {
    const [x, , z] = window.__dob.pos()
    return window.__sit
      .places()
      .filter((p) => p.free && p.stand)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]
  })
  if (!seat) fail('no free seat in Raffles Place')
  await teleport(seat.stand[0], seat.stand[1], seat.yaw)
  const prompt = () => page.evaluate(() => document.querySelector('.prompt')?.textContent?.replace(/\s+/g, ' ').trim() ?? '')
  await page.waitForFunction(() => /SIT$/.test(document.querySelector('.prompt')?.textContent?.trim() ?? ''), null, { polling: 200 })
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => /STAND UP$/.test(document.querySelector('.prompt')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''), null, { polling: 200 })
  await page.waitForTimeout(3000)
  await shot(page, 'seated-before')
  const sat = await page.evaluate(() => window.__dob.pos())
  await page.evaluate((p) => window.__travel.goTo({ kind: 'place', place: p }), exitB)
  await page.waitForFunction(() => window.__game.getState().trackStage === 'walk', null, { polling: 100 })
  await page.waitForFunction(([x, z]) => {
    const [px, , pz] = window.__dob.pos()
    return Math.hypot(px - x, pz - z) > 2
  }, [sat[0], sat[2]], { polling: 200 })
  await shot(page, 'seated-walking')
  const after = await prompt()
  if (/STAND UP$/.test(after)) fail(`still seated while walking: prompt "${after}"`)
  console.log(JSON.stringify({ seated: { seat: [seat.x, seat.z], sat: [sat[0], sat[2]], walkingAt: await page.evaluate(() => window.__dob.pos()), prompt: after } }))
  await page.close()

  // a phone: the long place name in the banner
  const phone = await open(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  await phone.evaluate((p) => window.__travel.goTo({ kind: 'place', place: p }), exitB)
  await pinned(phone, 'hold', 'phone-hold')
  await phone.close()
} catch (e) {
  console.error(`travel shots FAILED: ${e.message}`)
  code = 1
} finally {
  await browser.close()
}
process.exit(code)
