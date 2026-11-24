#!/usr/bin/env node
// A goal someone publishes while you are already in the city reaches you: the client half of "a second client finds
// a newly published goal" (the DB half is scripts/check-migrations/assert/goal.mjs). Playwright plays Supabase: it
// answers the profiles read itself, first with a member who has no goal, then, as if they had just saved one from
// another device, with the goal. Opening Find again must re-read the directory and find them by the goal's words.
//
//   SUPABASE_URL=http://supabase.stub SUPABASE_PUBLISHABLE_KEY=stub npx next dev -p 3911
//   node scripts/goal-fresh.mjs http://127.0.0.1:3911 <out-dir> [--chrome PATH]
//
// Nothing leaves the machine: every request to the stub origin is answered here.
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const STUB = 'http://supabase.stub'
const T = 240_000
/** HUD.tsx re-reads the directory at most this often when Find or the map opens */
const FRESH_AFTER_MS = 15_000

function findChrome() {
  const root = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return null
  const b = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((x, y) => Number(y.split('-')[1]) - Number(x.split('-')[1]))[0]
  return b ? join(root, b, 'chrome-linux64/chrome') : null
}

const args = process.argv.slice(2)
const chromeAt = args.indexOf('--chrome')
const chrome = chromeAt >= 0 ? args.splice(chromeAt, 2)[1] : (process.env.CHROME_PATH ?? findChrome())
if (args.length !== 2) {
  console.error('usage: node scripts/goal-fresh.mjs <base-url> <out-dir> [--chrome PATH]')
  process.exit(2)
}
const [base, outArg] = args
const out = resolve(outArg)
mkdirSync(out, { recursive: true })

const rhea = (goal) => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  name: 'Rhea Stub',
  role: 'Hardware Engineer',
  company: null,
  location: 'Raffles Place',
  building: null,
  previously: null,
  open_to_work: false,
  skills: [],
  portfolio: null,
  linkedin: null,
  x: null,
  character: 'developer',
  spot: 'junction',
  status: 'approved',
  note_text: goal ? 'Looking for a badminton kaki' : null,
  note_emoji: goal ? '🏸' : null,
  note_expires_at: null,
  created_at: '2026-11-01T00:00:00Z',
})

const fail = (msg) => {
  throw new Error(msg)
}

const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
let code = 0
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  await ctx.addInitScript(() => localStorage.setItem('pos.slowOk', '1'))
  let published = false
  const reads = []
  await ctx.route(`${STUB}/**`, (route) => {
    const url = route.request().url()
    if (/\/rest\/v1\/profiles\b/.test(url)) {
      reads.push({ at: Date.now(), published })
      return route.fulfill({ json: [rhea(published)] })
    }
    return route.fulfill({ json: /\/rest\/v1\//.test(url) ? [] : {} })
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))

  await page.goto(`${base}/?time=12:00`, { waitUntil: 'load', timeout: T })
  await page.waitForSelector('.intro--ready', { timeout: T })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: T })
  await page.waitForFunction(() => window.__dir?.getState().real.some((p) => p.name === 'RHEA STUB'), null, { timeout: T })

  const find = async (q) => {
    await page.keyboard.press('KeyF')
    await page.waitForSelector('.find-input input', { timeout: T })
    await page.fill('.find-input input', q)
    await page.waitForTimeout(1500) // the finder recomputes on its 500 ms tick
    const names = await page.locator('.find-row').allInnerTexts()
    return names.some((t) => t.includes('RHEA STUB'))
  }

  if (await find('badminton')) fail('Rhea was found by a goal she has not set yet')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.find', { state: 'detached', timeout: T })

  // Rhea saves a goal on her own device
  published = true
  const before = reads.length
  await page.waitForTimeout(FRESH_AFTER_MS + 1000)
  const found = await find('badminton')
  await page.screenshot({ path: join(out, 'fresh-find.png') })
  const fresh = reads.slice(before).filter((r) => r.published).length
  if (!fresh) fail('opening Find did not read the directory again')
  if (!found) fail('the newly published goal is not found by its words')
  if (errors.length) fail(`the page threw: ${errors.join(' | ')}`)
  console.log(JSON.stringify({ ok: true, profileReads: reads.length, freshReadsAfterPublish: fresh, shot: join(out, 'fresh-find.png') }))
} catch (e) {
  console.error(`FAILED: ${e.message}`)
  code = 1
} finally {
  await browser.close()
}
process.exit(code)
