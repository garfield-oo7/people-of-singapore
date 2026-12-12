#!/usr/bin/env node
// Proves the sit mechanic in the real app: walking into a Raffles Place seat is blocked, E next to it sits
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

/** The camera yaw that makes W walk along world direction (dx, dz) (Player.tsx: forward = (-sin yaw, -cos yaw)). */
const yawFor = (dx, dz) => Math.atan2(-dx, -dz)
/** A seat place's frame: the way its sitter faces, and how far (x, z) is in front of it. */
const fwd = (p) => [Math.sin(p.yaw), Math.cos(p.yaw)]
const ahead = (p, x, z) => (x - p.x) * fwd(p)[0] + (z - p.z) * fwd(p)[1]
const inFront = (p, k) => [p.x + fwd(p)[0] * k, p.z + fwd(p)[1] * k]
/** The free place nearest you whose stand point is in front of it (src/game/sit/occupancy.ts, dev hook). */
const pickSeat = (page) =>
  page.evaluate(() => {
    const [x, , z] = window.__dob.pos()
    const front = (p) => p.stand && (p.stand[0] - p.x) * Math.sin(p.yaw) + (p.stand[1] - p.z) * Math.cos(p.yaw) > 0.5
    return (
      window.__sit
        .places()
        .filter((p) => p.free && front(p))
        .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null
    )
  })

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`)
}

async function enter(page, query = '') {
  await page.goto(`${base}/?time=12:00&debug&q=low${query}`, {
    waitUntil: 'load',
    timeout: 180_000,
  })
  await page.waitForSelector('.intro--ready', { timeout: 180_000 })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: 180_000 })
  await page.waitForFunction(
    () => {
      const intro = document.querySelector('.intro')
      return !intro || getComputedStyle(intro).opacity === '0'
    },
    null,
    { timeout: 180_000, polling: 500 },
  )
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
// The game advances a capped simulation delta per frame. Under load, STAND UP
// appears while the avatar is still easing onto the seat.
function waitOnSeat(page) {
  return page.waitForFunction(() => {
    const [x, , z] = window.__dob.pos()
    return window.__sit.places().some((p) => Math.hypot(p.x - x, p.z - z) < 0.05)
  }, null, { timeout: 120_000, polling: 200 })
}

function waitInFront(page, seat) {
  return page.waitForFunction(({ x, z, yaw }) => {
    const [px, , pz] = window.__dob.pos()
    return document.querySelector('.prompt')?.textContent?.trim().endsWith('SIT')
      && (px - x) * Math.sin(yaw) + (pz - z) * Math.cos(yaw) > 0.6
  }, seat, { timeout: 120_000, polling: 200 })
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
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))

  // --- Raffles Place: the seat nearest the spawn (a granite seat wall round a lawn) -------------------
  await enter(page)
  const seat = await pickSeat(page)
  if (!seat) throw new Error('Raffles Place has no free seat with room in front')
  const [fx0, fz0] = fwd(seat)
  // 2.2 m in front of it, walking straight at it
  const [bx, bz] = inFront(seat, 2.2)
  await teleport(page, bx, bz, yawFor(-fx0, -fz0), 0.35)
  await frames(page, 2)
  await hold(page, 'KeyW', 40)
  const [px, , pz] = await pos(page)
  // it must have walked up to the seat and stopped against it, not passed through or stood still
  const stop = ahead(seat, px, pz)
  check('walking into the seat is blocked', stop > 0.5 && stop < 1.2, `stopped ${stop.toFixed(2)} m in front (started 2.2 m out)`)
  await page.screenshot({ path: join(out, '1-raffles-blocked.png') })

  // in front of it, facing it
  const [fx, fz] = inFront(seat, 1.1)
  await teleport(page, fx, fz, yawFor(-fx0, -fz0), 0.3)
  check('next to a free seat the prompt says SIT', await until(page, async (p) => (await prompt(p))?.endsWith('SIT')), `prompt: ${await prompt(page)}`)
  await page.screenshot({ path: join(out, '2-raffles-prompt.png') })

  await page.keyboard.press('KeyE')
  await until(page, async (p) => (await prompt(p))?.endsWith('STAND UP'))
  await waitOnSeat(page)
  const [sx, sy, sz] = await pos(page)
  // the nearest place to where you stood: this one or its neighbour on the same wall
  const onSeat = await page.evaluate(([x, z]) => window.__sit.places().some((p) => Math.hypot(p.x - x, p.z - z) < 0.05), [sx, sz])
  check('E sits you on the seat', onSeat && Math.abs(ahead(seat, sx, sz)) < 0.05, `at (${sx}, ${sz}), y = ${sy}`)
  check('seated, the prompt says STAND UP', (await prompt(page))?.endsWith('STAND UP'), `prompt: ${await prompt(page)}`)
  // look at them from in front, three-quarters on (the follow camera sits along (sin yaw, cos yaw) from you)
  await view(page, Math.atan2(fx0 * 0.8 + fz0 * 0.6, fz0 * 0.8 - fx0 * 0.6), 0.12)
  await frames(page, 12)
  await page.screenshot({ path: join(out, '3-raffles-seated.png') })

  await hold(page, 'KeyW', 1)
  await waitInFront(page, seat)
  const [ux, , uz] = await pos(page)
  check('a move key stands you up, in front of the seat', ahead(seat, ux, uz) > 0.6, `${ahead(seat, ux, uz).toFixed(2)} m in front`)
  await page.screenshot({ path: join(out, '4-raffles-stood.png') })

  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => document.querySelector('.prompt')?.textContent?.trim().endsWith('STAND UP'))
  await waitOnSeat(page)
  await page.keyboard.press('KeyE')
  await waitInFront(page, seat)
  const [ex, , ez] = await pos(page)
  check('E stands you up too', ahead(seat, ex, ez) > 0.6, `${ahead(seat, ex, ez).toFixed(2)} m in front`)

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
    await waitOnSeat(page)
    const [kx, , kz] = await pos(page)
    check('E sits you on the stool', Math.hypot(kx - stool.x, kz - stool.z) < 0.05, `at (${kx}, ${kz})`)
    await view(page, stool.yaw + 0.9, 0.25)
    await frames(page, 12)
    await page.screenshot({ path: join(out, '6-kopitiam-seated.png') })
  }

  // --- a phone: the prompt is the button (one page at a time: SwiftShader is slow enough) -----------
  await page.close()
  const phone = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  })
  await phone.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  phone.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  await enter(phone)
  await teleport(phone, fx, fz, yawFor(-fx0, -fz0), 0.3)
  check(
    'on a phone, next to a free seat there is a SIT button',
    await until(phone, async (p) => (await prompt(p))?.endsWith('SIT')),
    `prompt: ${await prompt(phone)}`,
  )
  await phone.tap('.prompt')
  await until(phone, async (p) => (await prompt(p))?.endsWith('STAND UP'))
  await waitOnSeat(phone)
  const [tx, , tz] = await pos(phone)
  check('tapping SIT sits you on the seat', Math.abs(ahead(seat, tx, tz)) < 0.05, `${ahead(seat, tx, tz).toFixed(2)} m in front`)
  await phone.screenshot({ path: join(out, '7-phone-seated.png') })
  await phone.tap('.prompt')
  await waitInFront(phone, seat)
  const [qx, , qz] = await pos(phone)
  check('tapping STAND UP stands you up', ahead(seat, qx, qz) > 0.6, `${ahead(seat, qx, qz).toFixed(2)} m in front`)
} finally {
  await browser.close()
}
check('the page threw nothing', errors.length === 0, errors.join(' | '))
process.exit(results.every((r) => r.ok) ? 0 : 1)
