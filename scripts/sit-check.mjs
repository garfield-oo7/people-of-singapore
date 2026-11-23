#!/usr/bin/env node
// Proves the sit mechanic in the real app: walking into a Raffles Place bench is blocked, E next to it sits
// you down (on the seat, facing its way, the prompt turning to STAND UP), a move key stands you up again, and a
// kopitiam stool in Tanjong Pagar works the same. Saves a screenshot of each step and exits non-zero on a miss.
//
//   node scripts/sit-check.mjs <base-url> <out-dir> [--chrome /path/to/chrome]
//
// Needs a dev server (`npm run dev`): it drives the player through the dev-only window.__dob hooks. Waits are
// counted in drawn frames, not seconds: SwiftShader on a busy machine can take seconds per frame, and the game
// moves you at most 0.05 s of travel per frame.
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const [base, outArg] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--chrome')
if (!base || !outArg) {
  console.error('usage: node scripts/sit-check.mjs <base-url> <out-dir> [--chrome PATH]')
  process.exit(2)
}
const out = resolve(outArg)
mkdirSync(out, { recursive: true })
const chromeArg = process.argv.indexOf('--chrome')
const chrome = chromeArg > 0 ? process.argv[chromeArg + 1] : (process.env.CHROME_PATH ?? findChrome())

function findChrome() {
  const root = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return null
  const builds = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  return builds.map((b) => join(root, b, 'chrome-linux64/chrome')).find(existsSync) ?? null
}

// Raffles Place park frame (src/game/sg/raffles/layout.ts inPark): u across the park, v along it.
const PARK_YAW = -0.098
const inPark = (u, v) => [-2.5 + u * Math.cos(PARK_YAW) + v * Math.sin(PARK_YAW), v * Math.cos(PARK_YAW) - u * Math.sin(PARK_YAW)]
const toPark = (x, z) => [(x + 2.5) * Math.cos(PARK_YAW) - z * Math.sin(PARK_YAW), (x + 2.5) * Math.sin(PARK_YAW) + z * Math.cos(PARK_YAW)]
/** The camera yaw that makes W walk along world direction (dx, dz) (Player.tsx: forward = (-sin yaw, -cos yaw)). */
const yawFor = (dx, dz) => Math.atan2(-dx, -dz)
const BENCH = { u: 10.5, v: 6 } // src/game/sg/raffles/seats.ts: BENCH_U, a BENCH_V
const uDir = [Math.cos(PARK_YAW), -Math.sin(PARK_YAW)]

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`)
}

async function enter(page, query = '') {
  await page.goto(`${base}/?time=12:00&debug&q=low${query}`, { waitUntil: 'load', timeout: 180_000 })
  await page.waitForSelector('.intro--ready', { timeout: 180_000 })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: 180_000 })
  await page.waitForFunction(() => {
    const intro = document.querySelector('.intro')
    return !intro || getComputedStyle(intro).opacity === '0'
  }, null, { timeout: 180_000, polling: 500 })
  await frames(page, 4)
}

const pos = (page) => page.evaluate(() => window.__dob.pos())
const prompt = (page) => page.evaluate(() => document.querySelector('.prompt')?.textContent?.replace(/\s+/g, ' ').trim() ?? null)
const teleport = (page, x, z, yaw, pitch = 0.22) => page.evaluate(([x, z, yaw, pitch]) => window.__dob.teleport(x, z, yaw, pitch), [x, z, yaw, pitch])
const view = (page, yaw, pitch) => page.evaluate(([yaw, pitch]) => window.__dob.view(yaw, pitch), [yaw, pitch])
const drawn = (page) => page.evaluate(() => window.__renderStats?.frames ?? 0)
/** Wait until the game has drawn n more frames. */
async function frames(page, n, ms = 600_000) {
  const start = await drawn(page)
  const t0 = Date.now()
  while ((await drawn(page)) < start + n && Date.now() - t0 < ms) await page.waitForTimeout(200)
}
/** Wait until fn(page) is true, for up to n drawn frames. */
async function until(page, fn, n = 30) {
  const start = await drawn(page)
  const t0 = Date.now()
  while ((await drawn(page)) < start + n && Date.now() - t0 < 600_000) {
    if (await fn(page)) return true
    await page.waitForTimeout(200)
  }
  return fn(page)
}
/** Hold a key down for n drawn frames. */
async function hold(page, key, n) {
  await page.keyboard.down(key)
  await frames(page, n)
  await page.keyboard.up(key)
}

const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))

  // --- Raffles Place: a park bench ---------------------------------------------------------------
  await enter(page)
  // behind the bench on the promenade, walking straight at it
  const [bx, bz] = inPark(BENCH.u + 2, BENCH.v)
  await teleport(page, bx, bz, yawFor(-uDir[0], -uDir[1]), 0.35)
  await frames(page, 2)
  await hold(page, 'KeyW', 40)
  const [px, , pz] = await pos(page)
  const [pu] = toPark(px, pz)
  // it must have walked up to the bench (from u + 2) and stopped against it, not passed through or stood still
  check('walking into the bench is blocked', pu > BENCH.u + 0.4 && pu < BENCH.u + 1, `stopped at u = ${pu.toFixed(2)} (bench at ${BENCH.u}, started at ${BENCH.u + 2})`)
  await page.screenshot({ path: join(out, '1-raffles-blocked.png') })

  // in front of it, facing it
  const [fx, fz] = inPark(BENCH.u - 1.1, BENCH.v)
  await teleport(page, fx, fz, yawFor(uDir[0], uDir[1]), 0.3)
  check('next to a free seat the prompt says SIT', await until(page, async (p) => (await prompt(p))?.endsWith('SIT')), `prompt: ${await prompt(page)}`)
  await page.screenshot({ path: join(out, '2-raffles-prompt.png') })

  await page.keyboard.press('KeyE')
  await until(page, async (p) => (await prompt(p))?.endsWith('STAND UP'))
  await frames(page, 14)
  const [sx, sy, sz] = await pos(page)
  const [su, sv] = toPark(sx, sz)
  check('E sits you on the bench', Math.abs(su - BENCH.u) < 0.05 && Math.abs(sv - BENCH.v) <= 0.61, `at u = ${su.toFixed(2)}, v = ${sv.toFixed(2)}, y = ${sy}`)
  check('seated, the prompt says STAND UP', (await prompt(page))?.endsWith('STAND UP'), `prompt: ${await prompt(page)}`)
  // look at them from the lawn side, three-quarters on (the follow camera sits along (sin yaw, cos yaw) from you)
  const vDir = [Math.sin(PARK_YAW), Math.cos(PARK_YAW)]
  await view(page, Math.atan2(-uDir[0] * 0.8 + vDir[0] * 0.6, -uDir[1] * 0.8 + vDir[1] * 0.6), 0.12)
  await frames(page, 12)
  await page.screenshot({ path: join(out, '3-raffles-seated.png') })

  await hold(page, 'KeyW', 1)
  await frames(page, 12)
  const [ux, , uz] = await pos(page)
  const [uu] = toPark(ux, uz)
  check('a move key stands you up, in front of the bench', uu < BENCH.u - 0.6, `at u = ${uu.toFixed(2)}`)
  await page.screenshot({ path: join(out, '4-raffles-stood.png') })

  await page.keyboard.press('KeyE')
  await until(page, async (p) => (await prompt(p))?.endsWith('STAND UP'))
  await frames(page, 12)
  await page.keyboard.press('KeyE')
  await frames(page, 12)
  const [ex, , ez] = await pos(page)
  check('E stands you up too', toPark(ex, ez)[0] < BENCH.u - 0.6, `at u = ${toPark(ex, ez)[0].toFixed(2)}`)

  // --- Tanjong Pagar: residents at the kopitiam, and a stool for you ---------------------------------
  await enter(page, '&district=tanjongpagar')
  await teleport(page, -20.5, 12.5, 0.15, 0.35)
  await frames(page, 10)
  const seated = await page.evaluate(() => {
    const places = window.__sit.places()
    return [...window.__bodies.entries()].filter(([id, b]) => id !== 'portal' && places.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < 0.05)).map(([id]) => id)
  })
  check('residents sit at the kopitiam and the void deck', seated.length > 0, seated.join(', '))
  await page.screenshot({ path: join(out, '5-kopitiam-residents.png') })
  const stool = await page.evaluate(() => window.__sit?.places().find((p) => Math.abs(p.h - 0.46) < 0.01))
  check('Tanjong Pagar has kopitiam stools to sit on', !!stool, stool ? `stool at (${stool.x.toFixed(2)}, ${stool.z.toFixed(2)})` : 'none')
  if (stool) {
    const [sx2, sz2] = stool.stand
    await teleport(page, sx2, sz2, yawFor(stool.x - sx2, stool.z - sz2), 0.3)
    await until(page, async (p) => (await prompt(p))?.endsWith('SIT'))
    await page.keyboard.press('KeyE')
    await until(page, async (p) => (await prompt(p))?.endsWith('STAND UP'))
    await frames(page, 14)
    const [kx, , kz] = await pos(page)
    check('E sits you on the stool', Math.hypot(kx - stool.x, kz - stool.z) < 0.05, `at (${kx}, ${kz})`)
    await view(page, stool.yaw + 0.9, 0.25)
    await frames(page, 12)
    await page.screenshot({ path: join(out, '6-kopitiam-seated.png') })
  }

  // --- a phone: the prompt is the button (one page at a time: SwiftShader is slow enough) -----------
  await page.close()
  const phone = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  phone.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  await enter(phone)
  await teleport(phone, fx, fz, yawFor(uDir[0], uDir[1]), 0.3)
  check('on a phone, next to a free seat there is a SIT button', await until(phone, async (p) => (await prompt(p))?.endsWith('SIT')), `prompt: ${await prompt(phone)}`)
  await phone.tap('.prompt')
  await until(phone, async (p) => (await prompt(p))?.endsWith('STAND UP'))
  await frames(phone, 14)
  const [tx, , tz] = await pos(phone)
  check('tapping SIT sits you on the bench', Math.abs(toPark(tx, tz)[0] - BENCH.u) < 0.05, `at u = ${toPark(tx, tz)[0].toFixed(2)}`)
  await phone.screenshot({ path: join(out, '7-phone-seated.png') })
  await phone.tap('.prompt')
  await frames(phone, 12)
  const [qx, , qz] = await pos(phone)
  check('tapping STAND UP stands you up', toPark(qx, qz)[0] < BENCH.u - 0.6, `at u = ${toPark(qx, qz)[0].toFixed(2)}`)
} finally {
  await browser.close()
}
check('the page threw nothing', errors.length === 0, errors.join(' | '))
process.exit(results.every((r) => r.ok) ? 0 : 1)
