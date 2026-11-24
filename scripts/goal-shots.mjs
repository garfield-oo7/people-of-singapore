#!/usr/bin/env node
// Proof shots for the goal (parity U3) on a desktop (1280 and 1000 wide) and a touch phone (portrait and landscape),
// through the real paths:
// the signup goal step, the ADD YOUR GOAL card and pill, the goal editor (N on a keyboard, the card's button on
// touch), "You're on the map" after saving, the map's person card with a goal, and the compact phone HUD.
//
//   node scripts/goal-shots.mjs <base-url> <out-dir> [--chrome /path/to/chrome]
//
// Needs `npm run dev` (the window.__dir / __map / __game hooks are dev-only) and no Supabase env: being a member
// is simulated by putting an approved row in the directory, so nothing is written anywhere. Exits non-zero when a
// step's screen is missing or says the wrong thing, or when the nudge sits on another piece of the HUD.
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const T = 240_000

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

const args = process.argv.slice(2)
const chromeAt = args.indexOf('--chrome')
const chrome = chromeAt >= 0 ? args.splice(chromeAt, 2)[1] : (process.env.CHROME_PATH ?? findChrome())
if (args.length !== 2) {
  console.error('usage: node scripts/goal-shots.mjs <base-url> <out-dir> [--chrome PATH]')
  process.exit(2)
}
const base = args[0].replace(/\/$/, '')
const out = resolve(args[1])
mkdirSync(out, { recursive: true })

const SIZES = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  narrow: { viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  landscape: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
/** HUD pieces the nudge must never sit on */
const HUD_PIECES = ['.hud-location', '.ms', '.hud-status', '.hud-keys', '.mm-wrap', '.you', '.touch-map', '.touch-pause', '.toast', '.tracker']
// SwiftShader draws a frame every second or so, which stretches the card's 0.55 s drop-in to several seconds of
// opacity 0 and the 8.5 s card-to-pill timer runs out first. Reduced motion (which goal.css honours) shows it at once.
for (const s of Object.values(SIZES)) s.reducedMotion = 'reduce'

const fail = (msg) => {
  throw new Error(msg)
}

const ME = {
  id: '00000000-0000-4000-8000-0000000000ff',
  name: 'Mei Lin Tan',
  role: 'Product Designer',
  company: 'Studio',
  location: 'Raffles Place',
  building: null,
  previously: null,
  open_to_work: false,
  skills: [],
  portfolio: null,
  linkedin: null,
  x: null,
  character: 'designer',
  spot: 'junction',
  status: 'approved',
  note_text: null,
  note_emoji: null,
  note_expires_at: null,
  created_at: '2026-11-24T00:00:00Z',
}

async function run(browser, size) {
  const touch = !!SIZES[size].hasTouch
  const ctx = await browser.newContext(SIZES[size])
  await ctx.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  const shots = []
  const clearOfHud = async (what) => {
    const hits = await page.evaluate((pieces) => {
      const box = (el) => el.getBoundingClientRect()
      const seen = (el) => {
        const r = box(el)
        const cs = getComputedStyle(el)
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
      }
      const n = document.querySelector('.ga')
      if (!n) return ['no nudge on screen']
      const a = box(n)
      return pieces.flatMap((sel) =>
        [...document.querySelectorAll(sel)]
          .filter(seen)
          .filter((el) => {
            const b = box(el)
            return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
          })
          .map(() => sel),
      )
    }, HUD_PIECES)
    if (hits.length) fail(`the ${what} overlaps ${hits.join(', ')}`)
  }
  const shot = async (name) => {
    // land the UI's entrance animations (buttons pop in from opacity 0): SwiftShader leaves them mid-way for seconds
    await page.evaluate(() =>
      document.getAnimations().forEach((a) => {
        try {
          a.finish()
        } catch {
          // infinite (a bobbing token): leave it running
        }
      }),
    )
    const path = join(out, `${size}-${name}.png`)
    await page.screenshot({ path, timeout: T })
    shots.push(path)
  }
  const text = (sel) => page.locator(sel).first().innerText({ timeout: T })
  const tap = (sel) => (touch ? page.locator(sel).first().tap({ timeout: T }) : page.locator(sel).first().click({ timeout: T }))

  try {
    await page.goto(`${base}/?time=12:00`, { waitUntil: 'load', timeout: T })
    await page.waitForSelector('.intro--ready', { timeout: T })
    if (touch) await tap('.intro-cta button')
    else await page.keyboard.press('Enter')
    await page.waitForSelector('.hud-district', { timeout: T })
    await page.waitForFunction(() => {
      const intro = document.querySelector('.intro')
      return !intro || getComputedStyle(intro).opacity === '0'
    }, null, { timeout: T, polling: 500 })

    // the HUD: on touch the Find button is the magnifier alone
    const findText = await page.evaluate(() => {
      const t = document.querySelector('.hud-find-text')
      return t && getComputedStyle(t).display !== 'none' ? t.textContent : ''
    })
    if (touch ? findText !== '' : findText !== 'FIND SOMEONE') fail(`Find button text on ${size}: ${JSON.stringify(findText)}`)
    await shot('hud')

    // signup: become visible → apply → email → look → who → the goal step
    if (touch) {
      await tap('.ghostbar-cta')
      await page.getByText('APPLY TO JOIN').first().tap({ timeout: T })
    } else {
      await page.keyboard.press('KeyV')
      await page.waitForSelector('.cr-panel--gate', { timeout: T })
      await page.keyboard.press('Digit2')
      await page.keyboard.press('Enter')
    }
    await page.fill('input[type=email]', 'mei@example.test', { timeout: T })
    await tap('.cr-next') // → look
    await tap('.cr-next') // → who
    await page.fill('input[placeholder="Tan Wei Ling"]', 'Mei Lin Tan', { timeout: T })
    await page.fill('input[placeholder="Product Designer"]', 'Product Designer', { timeout: T })
    await tap('.cr-next') // → goal
    if ((await text('.cr-title')) !== 'WHAT ARE YOU LOOKING FOR?') fail(`signup step after WHO: ${await text('.cr-title')}`)
    const sugs = await page.locator('.cr-goal-sugs .st-sug').count()
    if (sugs !== 7) fail(`signup goal step offers ${sugs} suggestions, not 7`)
    await tap('.cr-goal-sugs .st-sug:has-text("kopi")')
    const goalText = await page.evaluate(() => JSON.parse(localStorage.getItem('dob.draft') ?? '{}').goalText)
    if (goalText !== 'Anyone up for kopi?') fail(`the draft did not keep the goal: ${JSON.stringify(goalText)}`)
    await shot('signup-goal')
    await tap('.cr-close')
    await page.waitForSelector('.cr', { state: 'detached', timeout: T })

    // a member with no goal (desktop) or an expired one (phone): the card drops in after 3.5 s
    const expired = touch
    await page.evaluate(
      ({ me, expired }) => {
        const row = expired ? { ...me, note_text: 'Looking for early users', note_emoji: '🧪', note_expires_at: new Date(Date.now() - 60_000).toISOString() } : me
        window.__dir.setState({ me: row, userId: row.id, loaded: true })
      },
      { me: ME, expired },
    )
    await page.waitForFunction(() => {
      const g = document.querySelector('.ga--card')
      return g && getComputedStyle(g).opacity === '1'
    }, null, { timeout: T, polling: 200 })
    await clearOfHud('card')
    const card = await page.locator('.ga-title').textContent({ timeout: T }) // the copy, before the CSS uppercases it
    const want = expired ? 'Your goal expired.' : 'Nobody knows what you’re here for.'
    if (card !== want) fail(`nudge card says ${JSON.stringify(card)}, expected ${JSON.stringify(want)}`)
    await shot('nudge')

    // the card turns into the pill after 8.5 s; a slow screenshot can outlast that, and the pill opens the editor too
    if (touch) {
      await tap('.ga-go, .ga--pill') // ADD YOUR GOAL
    } else {
      // LATER → the pill (the card may already have turned into it on its own while the last shot was taken)
      await page.locator('.ga-later').click({ timeout: 3000 }).catch(() => {})
      await page.waitForSelector('.ga--pill', { timeout: T })
      await clearOfHud('pill')
      await shot('nudge-pill')
      await page.keyboard.press('KeyN')
    }
    await page.waitForSelector('.st-row', { timeout: T })
    if ((await text('.you-pp .cr-title')) !== 'WHAT ARE YOU LOOKING FOR?') fail('the goal editor has the wrong title')
    const tabs = await page.locator('.you-tab').allInnerTexts()
    if (!tabs[0]?.startsWith('GOAL')) fail(`You tabs: ${JSON.stringify(tabs)}`)
    await tap('.st-sugs .st-sug:has-text("co-founder")')
    await shot('editor')
    await tap('.st-actions .cr-next') // SAVE
    await page.waitForSelector('.ga--done', { timeout: T })
    await clearOfHud('done tick')
    await shot('nudge-done')
    await page.waitForSelector('.ga', { state: 'detached', timeout: T })

    // the map's person card shows their goal
    await page.evaluate(() => window.__map.setState({ open: true, sel: { kind: 'person', id: 'weiling' } }))
    await page.waitForSelector('.map-sel-goal', { timeout: T })
    const mapGoal = await text('.map-sel-goal')
    if (!/kopi/i.test(mapGoal)) fail(`map card goal: ${JSON.stringify(mapGoal)}`)
    await shot('map-card')

    if (errors.length) fail(`the page threw: ${errors.join(' | ')}`)
    return { size, ok: true, shots }
  } finally {
    await ctx.close()
  }
}

const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
let code = 0
try {
  for (const size of Object.keys(SIZES)) {
    try {
      console.log(JSON.stringify(await run(browser, size)))
    } catch (e) {
      console.error(`${size} FAILED: ${e.message}`)
      code = 1
    }
  }
} finally {
  await browser.close()
}
process.exit(code)
