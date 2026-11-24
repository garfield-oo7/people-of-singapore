#!/usr/bin/env node
// The goal's timing and race fixes, in the real app (U3 fix round). Playwright plays Supabase for a signed-in approved
// member, so it can hold, fail and reorder requests:
//   1. the ADD YOUR GOAL card's clock stops while Find covers the street: closing Find later still brings the card
//   2. Ctrl+P and Cmd+P leave your profile shut and the browser's print alone; plain P opens it
//   3. a save the server refuses never says "You're on the map", and the pill comes back
//   4. Enter with UNTIL A DATE… and no date keeps the editor open and saves nothing
//   5. a Find read held from before a save, landing after it, leaves the saved goal in your tag (no pill)
//   6. a goal that runs out while you stand still leaves your tag, and the pill says it expired
//   7. a goal published just after a read reaches the Find you reopened inside the 15 s window, with no keypress
//   8. the admin card shows the goal an application carries
//
//   SUPABASE_URL=http://supabase.stub SUPABASE_PUBLISHABLE_KEY=stub npx next dev -p 4160
//   node scripts/goal-races.mjs http://127.0.0.1:4160 <out-dir> [--chrome PATH]
//
// Needs `next dev` (the window.__dir / __game hooks are dev-only). Nothing leaves the machine.
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const STUB = 'http://supabase.stub'
const T = 240_000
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
  console.error('usage: node scripts/goal-races.mjs <base-url> <out-dir> [--chrome PATH]')
  process.exit(2)
}
const [base, outArg] = args
const out = resolve(outArg)
mkdirSync(out, { recursive: true })

// a signed-in session for an approved member, in the storage key supabase-js uses for this origin
const ME = '00000000-0000-4000-8000-0000000000ee'
const RHEA = '00000000-0000-4000-8000-0000000000aa'
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 36000
const user = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'oz@goal.test', app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' }
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', email: user.email, exp, aud: 'authenticated' })}.sig`
const session = { access_token: jwt, refresh_token: 'stub', token_type: 'bearer', expires_in: 36000, expires_at: exp, user }

const row = (id, name, goal) => ({
  id,
  name,
  role: 'Product Designer',
  company: null,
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
  note_text: goal?.text ?? null,
  note_emoji: goal?.emoji ?? null,
  note_expires_at: goal?.expiresAt ? new Date(goal.expiresAt).toISOString() : null,
  created_at: id === ME ? '2026-11-02T00:00:00Z' : '2026-11-01T00:00:00Z',
})

const results = {}
const check = (name, ok, detail) => {
  results[name] = { ok: !!ok, ...(detail === undefined ? {} : { detail }) }
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`)
}

const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  await ctx.addInitScript((s) => {
    localStorage.setItem('pos.slowOk', '1')
    localStorage.setItem('sb-supabase-auth-token', s)
    // every appearance of the nudge's states, in order
    window.__nudge = []
    let last = ''
    new MutationObserver(() => {
      const el = document.querySelector('.ga')
      const now = el ? ['card', 'pill', 'done'].find((m) => el.classList.contains(`ga--${m}`)) : 'none'
      if (now !== last) window.__nudge.push((last = now))
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    // whether the app took P with a modifier (read after the event has gone through every listener)
    window.__pkeys = []
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyP') setTimeout(() => window.__pkeys.push({ ctrl: e.ctrlKey, meta: e.metaKey, prevented: e.defaultPrevented }))
    })
  }, JSON.stringify(session))

  // what the server holds, and how it answers
  let myGoal = null
  let rheaGoal = null
  let holdReads = false
  let patchMode = 'ok' // 'ok' | 'hold-then-fail'
  const held = []
  const reads = []
  const patches = []
  let heldPatch = null
  await ctx.route(`${STUB}/**`, async (route) => {
    const req = route.request()
    const url = req.url()
    if (/\/rest\/v1\/profiles\b/.test(url) && req.method() === 'GET') {
      const body = [row(ME, 'Oz Member', myGoal), row(RHEA, 'Rhea Stub', rheaGoal)]
      reads.push({ at: Date.now(), rhea: !!rheaGoal })
      if (holdReads) return held.push({ route, body })
      return route.fulfill({ json: body })
    }
    if (/\/rest\/v1\/profiles\b/.test(url) && req.method() === 'PATCH') {
      const b = JSON.parse(req.postData() || '{}')
      patches.push(b)
      if (patchMode === 'hold-then-fail') return (heldPatch = route)
      myGoal = b.note_text ? { text: b.note_text, emoji: b.note_emoji, expiresAt: b.note_expires_at ? Date.parse(b.note_expires_at) : null } : null
      return route.fulfill({ status: 204, body: '' })
    }
    if (/\/auth\/v1\/user/.test(url)) return route.fulfill({ json: user })
    return route.fulfill({ json: /\/rest\/v1\/rpc\//.test(url) ? null : /\/rest\/v1\//.test(url) ? [] : {} })
  })

  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })
  const game = () => page.evaluate(() => {
    const s = window.__game.getState()
    return { find: s.searchOpen, goal: s.statusOpen, profile: s.profileOpen }
  })
  const tag = () => page.locator('.you').innerText().catch(() => '')
  const meGoal = () => page.evaluate(() => window.__dir.getState().me?.note_text ?? null)
  const nudge = () => page.evaluate(() => [...window.__nudge])
  const blur = () => page.evaluate(() => document.activeElement?.blur())
  const openFind = async () => {
    await blur()
    await page.keyboard.press('KeyF')
    await page.waitForSelector('.find-input input', { timeout: T })
  }
  const closeFind = async () => {
    await page.keyboard.press('Escape')
    await page.waitForSelector('.find', { state: 'detached', timeout: T })
  }
  const saveGoal = async (text) => {
    await blur()
    await page.keyboard.press('KeyN')
    await page.waitForSelector('.st-row input', { timeout: T })
    await page.fill('.st-row input', text)
    await page.keyboard.press('Enter')
  }

  await page.goto(`${base}/?time=12:00`, { waitUntil: 'load', timeout: T })
  await page.waitForSelector('.intro--ready', { timeout: T })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: T })
  await page.waitForFunction((id) => window.__dir?.getState().me?.id === id, ME, { timeout: T })

  // 1. Find opens before the card is due and stays up past card + pill time (3.5 s + 8.5 s)
  await openFind()
  const findAt = Date.now()
  await page.waitForTimeout(14_000)
  await closeFind()
  await page.waitForSelector('.ga--card', { timeout: 60_000 })
  const seen1 = await nudge() // before the slow screenshot: the card's own 8.5 s may run out during it
  await shot('1-card-after-find')
  check('1. the card waits for the street: Find covered it 14 s, the card still comes first', seen1.join() === 'none,card', seen1)
  await page.locator('.ga-later').click({ timeout: 2000 }).catch(() => {}) // or it has already become the pill
  await page.waitForSelector('.ga--pill', { timeout: T })

  // 2. P with a modifier is the browser's
  await blur()
  await page.keyboard.press('Control+KeyP')
  await page.keyboard.press('Meta+KeyP')
  await page.waitForTimeout(800)
  const afterMods = await game()
  const mods = await page.evaluate(() => window.__pkeys.slice())
  await blur()
  await page.keyboard.press('KeyP')
  await page.waitForFunction(() => window.__game.getState().profileOpen, null, { timeout: T })
  await shot('2-plain-p-profile')
  check('2. Ctrl+P and Cmd+P open nothing and are not prevented; plain P opens your profile', !afterMods.profile && mods.length >= 2 && mods.slice(0, 2).every((k) => !k.prevented), { afterMods, mods })
  await blur()
  await page.keyboard.press('KeyP')
  await page.waitForFunction(() => !window.__game.getState().profileOpen, null, { timeout: T })

  // 3. the server refuses the save
  patchMode = 'hold-then-fail'
  const before3 = (await nudge()).length
  await saveGoal('Looking for a squash partner')
  await page.waitForFunction(() => document.querySelector('.you')?.innerText.includes('squash'), null, { timeout: T })
  await page.waitForTimeout(1500)
  await shot('3a-save-held')
  const whileHeld = (await nudge()).slice(before3)
  await heldPatch.fulfill({ status: 403, json: { code: '42501', message: 'permission denied', details: null, hint: null } })
  await page.waitForSelector('.toast--bad', { timeout: T })
  await page.waitForSelector('.ga--pill', { timeout: T })
  await shot('3b-save-failed')
  const all3 = (await nudge()).slice(before3)
  check("3. a refused save never says You're on the map, and the pill comes back", !all3.includes('done') && all3.at(-1) === 'pill' && !(await tag()).includes('squash'), { whileHeld, all3 })
  patchMode = 'ok'

  // 4. Enter with an empty custom date
  const patches4 = patches.length
  await blur()
  await page.keyboard.press('KeyN')
  await page.waitForSelector('.st-row input', { timeout: T })
  await page.fill('.st-row input', 'Kopi at three')
  await page.locator('.st-after .chip', { hasText: 'UNTIL A DATE' }).click()
  await page.locator('.st-row input').focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1500)
  await shot('4-custom-enter')
  check('4. Enter with no custom date keeps the editor open and saves nothing', (await game()).goal && patches.length === patches4 && (await page.locator('.cr-error').count()) === 1, { patches: patches.length - patches4 })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !window.__game.getState().statusOpen, null, { timeout: T })

  // 5. a Find read from before the save lands after it
  await page.waitForTimeout(Math.max(0, findAt + FRESH_AFTER_MS + 1000 - Date.now()))
  holdReads = true
  await openFind()
  await page.waitForFunction(() => true, null, { timeout: T })
  const t5 = Date.now()
  while (!held.length && Date.now() - t5 < 60_000) await page.waitForTimeout(250)
  await closeFind()
  holdReads = false
  const before5 = (await nudge()).length
  await saveGoal('Looking for a padel partner')
  await page.waitForFunction(() => window.__dir.getState().me?.note_text === 'Looking for a padel partner', null, { timeout: T })
  await page.waitForFunction((n) => window.__nudge.slice(n).includes('done'), before5, { timeout: T })
  await shot('5a-after-save')
  const held5 = held.length // the check means nothing unless a read from before the save was really held and delivered
  for (const h of held.splice(0)) await h.route.fulfill({ json: h.body.map((r) => (r.id === ME ? row(ME, 'Oz Member', null) : r)) })
  await page.waitForTimeout(4000)
  await shot('5b-after-stale-read')
  const tag5 = await tag()
  check('5. a held Find read from before the save, landing after it, leaves the goal', held5 > 0 && (await meGoal()) === 'Looking for a padel partner' && tag5.includes('padel') && (await page.locator('.ga--pill').count()) === 0, { held: held5, me: await meGoal(), tag: tag5 })

  // 6. a goal that runs out while you stand still
  const lastRead = reads.at(-1)?.at ?? 0
  await page.waitForTimeout(Math.max(0, lastRead + FRESH_AFTER_MS + 1000 - Date.now()))
  const ends = Date.now() + 20_000
  myGoal = { text: 'Leaving in a bit', emoji: '🏃', expiresAt: ends }
  await openFind()
  await closeFind()
  await page.waitForFunction(() => document.querySelector('.you')?.innerText.includes('Leaving in a bit'), null, { timeout: T })
  await shot('6a-before-expiry')
  await page.waitForFunction(() => !document.querySelector('.you')?.innerText.includes('Leaving in a bit'), null, { timeout: 60_000 })
  const late = Date.now() - ends
  await page.waitForSelector('.ga--pill', { timeout: T })
  await shot('6b-after-expiry')
  check('6. a goal that runs out while you stand still leaves your tag, and the pill says so', late < 3000 && /expired/i.test(await page.locator('.ga--pill').innerText()), { msAfterExpiry: late })

  // 7. Rhea publishes just after a read; Find, reopened inside the window, finds her with no further keypress
  const lastRead7 = reads.at(-1)?.at ?? 0
  await page.waitForTimeout(Math.max(0, lastRead7 + FRESH_AFTER_MS + 1000 - Date.now()))
  await openFind()
  await closeFind()
  const readAt = reads.at(-1).at
  rheaGoal = { text: 'Looking for a badminton kaki', emoji: '🏸' }
  await openFind()
  await page.fill('.find-input input', 'badminton')
  const reopened = Date.now() - readAt
  await page.waitForTimeout(1500)
  const atOnce = (await page.locator('.find-row', { hasText: 'RHEA STUB' }).count()) > 0
  await page.waitForSelector('.find-row:has-text("RHEA STUB")', { timeout: FRESH_AFTER_MS + 20_000 })
  await shot('7-trailing-find')
  const trailing = reads.filter((r) => r.rhea).length
  check('7. a goal published just after a read reaches Find reopened inside the window', !atOnce && trailing === 1, { reopenedMsAfterRead: reopened, foundAtOnce: atOnce, trailingReads: trailing })
  await closeFind()

  check('no page errors', errors.length === 0, errors)
  await ctx.close()

  // 8. the admin card
  const adm = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await adm.addInitScript((s) => localStorage.setItem('sb-supabase-auth-token', s), JSON.stringify(session))
  const app = {
    id: '00000000-0000-4000-8000-00000000a001',
    user_id: '00000000-0000-4000-8000-00000000b001',
    email: 'mei@apply.test',
    why: 'I run a hardware meetup near Raffles Place.',
    whatsapp: null,
    profile: { name: 'Mei Applies', role: 'Hardware Engineer', location: 'Raffles Place', skills: ['PCB'], note_text: 'Looking for a co-founder', note_emoji: '🤝' },
    status: 'under_review',
    payment_id: null,
    amount: null,
    currency: null,
    reason: null,
    paid_at: null,
    decided_at: null,
    created_at: '2026-11-20T00:00:00Z',
  }
  await adm.route(`${STUB}/**`, (route) => {
    const url = route.request().url()
    if (/\/rpc\/is_admin/.test(url)) return route.fulfill({ json: true })
    if (/\/rest\/v1\/applications\b/.test(url)) return route.fulfill({ json: [app] })
    if (/\/auth\/v1\/user/.test(url)) return route.fulfill({ json: user })
    return route.fulfill({ json: /\/rest\/v1\/rpc\//.test(url) ? null : /\/rest\/v1\//.test(url) ? [] : {} })
  })
  const ap = await adm.newPage()
  await ap.goto(`${base}/admin`, { waitUntil: 'load', timeout: T })
  await ap.waitForSelector('.adm-card', { timeout: T })
  const goalRow = await ap.locator('.adm-q', { hasText: 'GOAL' }).innerText().catch(() => '')
  await ap.locator('.adm-card').first().screenshot({ path: join(out, '8-admin-card.png') })
  check('8. the admin card shows the goal ACCEPT publishes', /GOAL/.test(goalRow) && goalRow.includes('🤝 Looking for a co-founder'), goalRow)
  await adm.close()
} catch (e) {
  results.crashed = { ok: false, detail: String(e.message ?? e) }
  console.error(`FAILED: ${e.message}`)
} finally {
  await browser.close()
}
const ok = Object.values(results).every((r) => r.ok)
console.log(JSON.stringify({ ok, results }))
process.exit(ok ? 0 : 1)
