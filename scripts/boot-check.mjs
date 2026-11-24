#!/usr/bin/env node
// Proves the graphics check and the diagnostics in a real browser (hud/BootCheck.tsx, hud/FrameGraph.tsx):
//   software  SwiftShader with nothing remembered: the warning card over the still, steps, ENTER ANYWAY, RELOAD,
//             legal links; ENTER ANYWAY opens the title; after a reload the city opens with no card
//   slow      a mocked strict-context refusal on an Intel GPU, in Safari: the neutral card, no settings path
//   none      WebGL switched off (--disable-3d-apis): the can't-draw card with RELOAD only, and no three.js loaded;
//             ?software doesn't change that
//   phone     390×844 touch with an iPhone user agent: phone advice, no desktop steps; the card fits, the legal links clear the EARLY ACCESS tag, a tap enters; then 844×390
//   debug     ?debug: counters on window.__renderStats and __budget, STATS folded by default, opened and folded
//             again across reloads while the counters keep running; ?perf hooks on localhost, none without it in production
//
//   node scripts/boot-check.mjs <base-url> <out-dir> [--dev] [--chrome PATH]
//
// Against `npm start` by default; --dev for `next dev`, where window.__dob is always on.
//
// One browser at a time. Screenshots go to <out-dir>; exits non-zero on the first failed check.
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const argv = process.argv.slice(2)
const dev = argv.includes('--dev')
const chromeArg = argv.includes('--chrome') ? argv[argv.indexOf('--chrome') + 1] : null
const [baseArg, outArg] = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--chrome')
if (!baseArg || !outArg) {
  console.error('usage: node scripts/boot-check.mjs <base-url> <out-dir> [--dev] [--chrome PATH]')
  process.exit(2)
}
const base = baseArg.replace(/\/$/, '')
const out = resolve(outArg)
mkdirSync(out, { recursive: true })
const TIMEOUT = 300_000
const SWIFTSHADER = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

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
const executablePath = chromeArg ?? process.env.CHROME_PATH ?? findChrome() ?? undefined

const check = (cond, what, detail) => {
  if (!cond) throw new Error(`${what}${detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`)
  console.log(`ok  ${what}`)
}
const text = (page, sel) => page.locator(sel).first().innerText({ timeout: TIMEOUT }).catch(() => null)
const shot = (page, name) => page.screenshot({ path: join(out, `${name}.png`), timeout: TIMEOUT })
const stillLoaded = (page) =>
  page.evaluate(async () => {
    const url = getComputedStyle(document.querySelector('.boot-still')).backgroundImage.match(/url\("?(.*?)"?\)/)?.[1]
    if (!url) return false
    const img = new Image()
    img.src = url
    await img.decode()
    return img.naturalWidth > 0
  })

async function withBrowser(args, run) {
  const browser = await chromium.launch({ headless: true, executablePath, args })
  try {
    await run(browser)
  } finally {
    await browser.close()
  }
}

// --- software: the card, ENTER ANYWAY, and the choice surviving a reload --------------------------------------
await withBrowser(SWIFTSHADER, async (browser) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.goto(`${base}/`, { waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.boot-still', { timeout: TIMEOUT })
  check((await text(page, '.still-k')) === 'GRAPHICS ACCELERATION IS OFF', 'software: the warning names the problem')
  check(/^Chrome: Settings → System/.test(await text(page, '.still-hint')), "software: Chrome's own steps")
  check((await page.locator('button', { hasText: 'ENTER ANYWAY' }).count()) === 1, 'software: ENTER ANYWAY offered')
  check((await page.locator('button', { hasText: 'RELOAD' }).count()) === 1, 'software: RELOAD offered')
  check((await page.locator('.legal-links a').allInnerTexts()).join(' ') === 'TERMS PRIVACY', 'software: legal links')
  check(await stillLoaded(page), 'software: the Raffles still loads')
  check((await page.locator('canvas').count()) === 0, 'software: no canvas behind the card')
  await shot(page, 'software-card')

  await page.locator('button', { hasText: 'ENTER ANYWAY' }).click()
  await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
  check((await page.locator('canvas').count()) > 0, 'software: ENTER ANYWAY opens the city')
  check((await page.evaluate(() => localStorage.getItem('pos.slowOk'))) === '1', 'software: the choice is remembered')
  check((await page.locator('.intro .legal-links a').count()) === 2, 'title: legal links on the title screen')
  await shot(page, 'title-legal-links')

  await page.reload({ waitUntil: 'load', timeout: TIMEOUT })
  const sawCard = await page
    .waitForSelector('.boot-still, .intro--ready', { timeout: TIMEOUT })
    .then((el) => el.evaluate((e) => e.classList.contains('boot-still')))
  check(!sawCard, 'software: after a reload the city opens with no card')
  check((await page.locator('canvas').count()) > 0, 'software: canvas mounted after the reload')
  await shot(page, 'software-after-reload')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: TIMEOUT })
  const hidden = await page.evaluate(() => {
    const link = document.querySelector('.intro .legal-links a')
    link.focus()
    return { inert: document.querySelector('.intro').inert, focused: document.activeElement === link }
  })
  check(hidden.inert && !hidden.focused, 'in the city: the faded title and its legal links take no focus', hidden)
  await page.close()
})

// --- slow: the browser refuses the strict context on a hardware GPU (mocked), in Safari -------------------------
await withBrowser(SWIFTSHADER, async (browser) => {
  const safari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, userAgent: safari })
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl2' && attrs?.failIfMajorPerformanceCaveat) return null
      return getContext.call(this, type, attrs)
    }
    const getParameter = WebGL2RenderingContext.prototype.getParameter
    WebGL2RenderingContext.prototype.getParameter = function (p) {
      return p === 0x9246 ? 'Intel(R) Iris(R) Xe Graphics' : getParameter.call(this, p) // UNMASKED_RENDERER_WEBGL
    }
  })
  await page.goto(`${base}/`, { waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.boot-still', { timeout: TIMEOUT })
  check((await text(page, '.still-k')) === 'THE CITY MAY RUN SLOWLY HERE', 'slow: a neutral heading')
  const body = await text(page, '.still-card')
  check(!/acceleration|graphics card|barely/i.test(body), 'slow: names no cause and no setting', body)
  check((await page.locator('.still-hint').count()) === 0, 'slow (Safari): no settings path')
  check((await page.locator('button', { hasText: 'ENTER ANYWAY' }).count()) === 1, 'slow: ENTER ANYWAY offered')
  await shot(page, 'slow-card')
  await page.close()
})

// --- none: no WebGL at all ------------------------------------------------------------------------------------
await withBrowser(['--disable-3d-apis'], async (browser) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const scripts = []
  page.on('response', (r) => r.request().resourceType() === 'script' && scripts.push(r))
  await page.goto(`${base}/`, { waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.boot-still', { timeout: TIMEOUT })
  check((await text(page, '.still-k')) === 'THIS BROWSER CAN’T DRAW 3D', 'none: the card says it cannot draw 3D')
  check((await page.locator('button', { hasText: 'ENTER ANYWAY' }).count()) === 0, 'none: no ENTER ANYWAY')
  check((await page.locator('button', { hasText: 'RELOAD' }).count()) === 1, 'none: RELOAD only')
  check((await page.locator('.legal-links a').count()) === 2, 'none: legal links on the fallback')
  await page.waitForTimeout(2000)
  const bodies = await Promise.all(scripts.map((r) => r.text().catch(() => '')))
  check(!bodies.some((b) => b.includes('WebGLRenderer')), 'none: three.js was never downloaded', scripts.length)
  await shot(page, 'none-card')

  await page.goto(`${base}/?software`, { waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.boot-still', { timeout: TIMEOUT })
  check((await text(page, '.still-k')) === 'THIS BROWSER CAN’T DRAW 3D', 'none + ?software: still the can’t-draw card')
  check((await page.locator('button', { hasText: 'ENTER ANYWAY' }).count()) === 0, 'none + ?software: no ENTER ANYWAY')
  await shot(page, 'none-software-flag')
  await page.close()
})

// --- phone: the card and the title on a touch screen ----------------------------------------------------------
await withBrowser(SWIFTSHADER, async (browser) => {
  const iphone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: iphone })
  const page = await ctx.newPage()
  // an iPhone's safe areas: the notch on top in portrait, on a side in landscape
  const cdp = await ctx.newCDPSession(page)
  const insets = (i) => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, left: 0, right: 0, ...i } })
  await insets({ top: 59, bottom: 34 })
  await page.goto(`${base}/`, { waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.boot-still', { timeout: TIMEOUT })
  const box = (sel) => page.locator(sel).first().boundingBox()
  const [tag, legal, card] = await Promise.all(['.intro-tag', '.legal-links', '.still-card'].map(box))
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  check(!overlap(tag, legal), 'phone: legal links clear the EARLY ACCESS tag', { tag, legal })
  check(legal.y >= 59 && tag.y >= 59, 'phone portrait: tag and legal links sit below the 59 px top inset', { tag, legal })
  check(card.y + card.height <= 844 - 34, 'phone portrait: the card ends above the 34 px bottom inset', card)
  check(card.y >= 0 && card.y + card.height <= 844 && card.x >= 0 && card.x + card.width <= 390, 'phone: the card fits the screen', card)
  // layout height: the button's pop-in animation scales its box for the first half second
  const enterHeight = await page.locator('.still-actions .btn-primary').evaluate((e) => e.offsetHeight)
  check(enterHeight >= 44, 'phone: ENTER ANYWAY is a full-size tap target', enterHeight)
  check((await page.locator('.still-hint').count()) === 0, 'phone (iPhone Chrome): no desktop settings path')
  check(/no switch for this/.test(await text(page, '.still-card')), 'phone (iPhone Chrome): phone advice instead')
  await shot(page, 'phone-card')
  await page.locator('.still-actions .btn-primary').tap()
  await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
  const [tag2, legal2] = await Promise.all(['.intro .intro-tag', '.intro .legal-links'].map(box))
  check(!overlap(tag2, legal2), 'phone: title legal links clear the tag', { tag2, legal2 })
  await shot(page, 'phone-title')
  await page.setViewportSize({ width: 844, height: 390 })
  await insets({ left: 59, right: 59, bottom: 21 })
  await page.evaluate(() => localStorage.removeItem('pos.slowOk'))
  await page.reload({ waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.boot-still', { timeout: TIMEOUT })
  const [landTag, land] = await Promise.all([box('.intro-tag'), box('.still-body')])
  check(land.y >= landTag.y + landTag.height, 'phone landscape: the title starts below the EARLY ACCESS tag', { landTag, land })
  const [landLegal, landCard] = await Promise.all([box('.legal-links'), box('.still-card')])
  check(!overlap(landLegal, land), 'phone landscape: legal links clear the title', land)
  check(landTag.x >= 59 && land.x >= 59, 'phone landscape: tag and card start right of the 59 px left inset', { landTag, land })
  check(landLegal.x + landLegal.width <= 844 - 59 && landCard.x + landCard.width <= 844 - 59, 'phone landscape: legal links and card end left of the 59 px right inset', { landLegal, landCard })
  await shot(page, 'phone-landscape-card')
  await ctx.close()
})

// --- debug: STATS panel, counters, remembered fold, perf hooks ------------------------------------------------
await withBrowser(SWIFTSHADER, async (browser) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(`${base}/`)

  await page.goto(`${base}/?debug`, { waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
  await page.waitForFunction(() => window.__renderStats?.calls > 0 && window.__renderStats.objects > 0, null, { timeout: TIMEOUT, polling: 500 })
  const stats = await page.evaluate(() => ({ ...window.__renderStats }))
  for (const k of ['calls', 'tris', 'geos', 'textures', 'progs', 'cam', 'frames', 'lines', 'points', 'objects', 'meshes', 'meshesInView', 'skinned', 'lights', 'width', 'height', 'gpu'])
    check(k in stats, `debug: __renderStats.${k}`)
  check(stats.meshesInView > 0 && stats.meshesInView <= stats.meshes, 'debug: meshes in view within meshes', stats)
  check((await page.evaluate(() => window.__budget?.fps)) === 1000, 'debug: __budget reads uncapped')
  check((await page.locator('.dbg-grid').count()) === 0, 'debug: STATS starts folded, so captures stay clear')
  await shot(page, 'debug-folded')

  await page.locator('.dbg-fold').click()
  check((await page.locator('.dbg-sec h4').allInnerTexts()).join(' ') === 'BUDGET RENDER QUALITY CITY', 'debug: STATS opens with its sections')
  await page.reload({ waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
  check((await page.locator('.dbg-grid').count()) === 1, 'debug: open STATS is remembered across a reload')
  await shot(page, 'debug-open')
  await page.locator('.dbg-fold').click()
  await page.reload({ waitUntil: 'load', timeout: TIMEOUT })
  await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
  check((await page.locator('.dbg-grid').count()) === 0, 'debug: folded STATS is remembered across a reload')
  const f0 = await page.evaluate(() => window.__renderStats.frames)
  await page.waitForFunction((n) => window.__renderStats.frames > n + 3, f0, { timeout: TIMEOUT, polling: 500 })
  check((await page.evaluate(() => window.__budget.drawn)) > f0, 'debug: counters keep running while STATS is folded')

  if (local) {
    await page.goto(`${base}/?perf`, { waitUntil: 'load', timeout: TIMEOUT })
    await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
    await page.waitForFunction(() => window.__dob && window.__renderStats, null, { timeout: TIMEOUT })
    const hooks = await page.evaluate(() => Object.keys(window.__dob))
    check(['scene', 'gl', 'camera', 'pos', 'teleport', 'camOverride'].every((k) => hooks.includes(k)), '?perf: hooks on localhost', hooks)
    await page.evaluate(() => window.__dob.camOverride([-2, 1.8, 24], [-2, 16, -40]))
    const f1 = await page.evaluate(() => window.__renderStats.frames)
    await page.waitForFunction((n) => window.__renderStats.frames > n + 3, f1, { timeout: TIMEOUT, polling: 500 })
    const cam = await page.evaluate(() => window.__renderStats.cam.map((v) => +v.toFixed(2)))
    check(JSON.stringify(cam) === JSON.stringify([-2, 1.8, 24]), '?perf: the camera override holds', cam)
    await page.goto(`${base}/`, { waitUntil: 'load', timeout: TIMEOUT })
    await page.waitForSelector('.intro--ready', { timeout: TIMEOUT })
    const dob = await page.evaluate(() => typeof window.__dob)
    if (!dev) check(dob === 'undefined', 'production without ?perf: no hooks', dob)
  }
  await page.close()
})

console.log(`boot-check: ok (shots in ${out})`)
