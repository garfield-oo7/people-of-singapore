#!/usr/bin/env node
// Two signed-in members chat in the real app (parity U6): ticks go sent → delivered → seen, typing shows and
// expires, day separators, "↓ NEW MESSAGE", and the cases that must not count as seen (a chat not opened yet, a
// hidden tab, a message scrolled away), plus a dropped live channel that catches up through chat_inbox.
//
// There is no local Supabase, so Playwright answers for it. Every request to SUPABASE_URL goes to an in-process
// database: PGlite with every migration in supabase/migrations, the stand-ins and caller roles of
// scripts/check-migrations. Realtime's websocket is answered from the broadcasts those migrations write
// (realtime.messages), with the join check run as the caller. The SQL, the row-level security and the
// broadcasts are the real ones; only the HTTP and socket transport is a stand-in.
//
//   SUPABASE_URL=http://127.0.0.1:3931 SUPABASE_PUBLISHABLE_KEY=proof npm run build && npx next start -p 3930
//   node scripts/chat-proof.mjs http://127.0.0.1:3930 <out-dir> [--chrome PATH]
//
// Desktop (Ana, 1280x800) and phone (Ben, 390x844, touch) run in one browser. Writes PNGs and proof.json to
// <out-dir>; exits non-zero when a step fails or a page throws.

import { PGlite } from '@electric-sql/pglite'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { harness } from './check-migrations/harness.mjs'

const API = 'http://127.0.0.1:3931'
/** supabase-js keeps the session under sb-<first label of the host>-auth-token */
const STORAGE_KEY = 'sb-127-auth-token'
const STEP_MS = 60_000
const LOAD_MS = 240_000

const argv = process.argv.slice(2)
const chromeArg = argv.includes('--chrome') ? argv[argv.indexOf('--chrome') + 1] : null
const [base, outArg] = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--chrome')
if (!base || !outArg) {
  console.error('usage: node scripts/chat-proof.mjs <base-url> <out-dir> [--chrome PATH]')
  process.exit(2)
}
const out = resolve(outArg)
mkdirSync(out, { recursive: true })

function chromePath() {
  if (chromeArg) return chromeArg
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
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

// ---------------------------------------------------------------------------
// the database: every migration, two members, a match with three days of history
// ---------------------------------------------------------------------------

const ROOT = resolve(import.meta.dirname, '..')
const db = await PGlite.create()
await db.exec(readFileSync(join(ROOT, 'scripts/check-migrations/supabase.sql'), 'utf8'))
for (const f of readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(ROOT, 'supabase/migrations', f), 'utf8'))
}
const { t } = harness(db)

const ana = { ...(await t.user({ name: 'Ana Tan', role: 'Product Designer' })), name: 'Ana Tan' }
const ben = { ...(await t.user({ name: 'Ben Lim', role: 'Backend Engineer' })), name: 'Ben Lim' }
const { id: conn } = await t.rpc(ana, 'send_connect_v2', ben.id, 'coffee', 'Kopi at Lau Pa Sat this week?')
await t.rpc(ben, 'respond_connect_v2', conn, true)

const HOUR = 3_600_000
const now = Date.now()
// anchored to Singapore calendar days so the separators read the same at any hour: three days ago, yesterday,
// and today between midnight SGT and a few minutes ago
const SGT = 8 * HOUR
const sgtMidnight = Math.floor((now + SGT) / (24 * HOUR)) * 24 * HOUR - SGT
const at = (day, hour) => (sgtMidnight - day * 24 * HOUR + hour * HOUR - now) / -HOUR // hours ago
const todayStep = Math.min(0.1, (now - sgtMidnight - 5 * 60_000) / HOUR / 17)
const history = [
  [at(3, 10), ana, 'Hi Ben! Saw you’re building the payments API at your place.'],
  [at(3, 10.1), ana, 'Would love to swap notes over kopi.'],
  [at(3, 10.5), ben, 'Hey Ana, sure. This week is busy but next is open.'],
  [at(3, 10.6), ben, 'Lau Pa Sat works for me.'],
  [at(1, 12), ana, 'Next Tuesday lunch?'],
  [at(1, 12.2), ben, 'Tuesday is good. 12:30?'],
  [at(1, 12.3), ana, '12:30 it is.'],
  [at(1, 12.5), ana, 'Satay street side or inside the hawker hall?'],
  [at(1, 12.8), ben, 'Inside, out of the sun.'],
  [at(1, 13.1), ben, 'I’ll grab a table near stall 10.'],
  ...Array.from({ length: 16 }, (_, i) => [
    5 / 60 + (15 - i) * todayStep,
    i % 3 === 2 ? ben : ana,
    [
      'Quick one: are you still on the design system team?',
      'Asking for a friend who wants to join.',
      'Yes, still there. Happy to intro.',
      'Amazing, thank you.',
      'She’s at the Tanjong Pagar office.',
      'Sure, send me her profile.',
      'Will do tonight.',
      'Also, is the MRT exit at Raffles Place still closed?',
      'Exit H is open again since Monday.',
      'Great, that’s the one near the Arcade.',
      'Do you want to bring anyone on Tuesday?',
      'Just me, keeping it small.',
      'Same here.',
      'See you then!',
      'One more thing: kopi or teh?',
      'Kopi siew dai, always.',
    ][i],
  ]),
]
for (const [hoursAgo, who, body] of history) {
  const at = new Date(now - hoursAgo * HOUR).toISOString()
  await t.sql(
    `insert into public.messages (connection_id, sender_id, body, created_at, delivered_at, seen_at) values ($1, $2, $3, $4, $4, $4)`,
    [conn, who.id, body, at],
  )
}
await t.sql(
  `update public.connections set last_message_at = now() - interval '30 minutes', from_read_at = now(), to_read_at = now(),
          from_seen_at = now(), to_seen_at = now() where id = $1`,
  [conn],
)
let lastBroadcast = Number((await t.sql(`select coalesce(max(id), 0) as n from realtime.messages`))[0].n)

const msgByBody = async (body) =>
  (await t.sql(`select id, delivered_at, seen_at from public.messages where body = $1`, [body]))[0] ?? null

// ---------------------------------------------------------------------------
// the stand-in transport: Supabase's HTTP API and the Realtime socket
// ---------------------------------------------------------------------------

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const EXP = Math.floor(now / 1000) + 30 * 86_400
const userJson = (u) => ({
  id: u.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: u.email,
  email_confirmed_at: new Date(now - 90 * 86_400_000).toISOString(),
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  created_at: new Date(now - 90 * 86_400_000).toISOString(),
})
const session = (u) => ({
  access_token: [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', iat: EXP - 30 * 86_400, exp: EXP }), 'proof'].join('.'),
  token_type: 'bearer',
  expires_in: 30 * 86_400,
  expires_at: EXP,
  refresh_token: `refresh-${u.id}`,
  user: userJson(u),
})

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'access-control-expose-headers': '*',
}
const calls = []

async function callRpc(u, fn, args) {
  const names = Object.keys(args)
  if (!names.every((n) => /^p_\w+$/.test(n))) throw new Error(`unexpected argument names for ${fn}`)
  const sql = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`
  const [row] = await t.as(u, sql, names.map((n) => args[n]))
  return row?.r ?? null
}

async function readTable(u, table, url, accept) {
  const select = url.searchParams.get('select') ?? '*'
  const cols = select === '*' ? '*' : select.split(',').map((c) => c.trim()).filter((c) => /^\w+$/.test(c)).join(', ')
  const where = []
  const params = []
  for (const [k, v] of url.searchParams) {
    const m = /^eq\.(.*)$/.exec(v)
    if (!m || !/^\w+$/.test(k)) continue
    params.push(m[1])
    where.push(`${k}::text = $${params.length}`)
  }
  const rows = await t.as(u, `select ${cols} from public.${table}${where.length ? ` where ${where.join(' and ')}` : ''}`, params)
  if (accept.includes('vnd.pgrst.object')) {
    return rows.length === 1 ? [200, rows[0]] : [406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: null, hint: null }]
  }
  return [200, rows]
}

async function answer(route, u) {
  const req = route.request()
  const url = new URL(req.url())
  const json = (status, body) =>
    route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: body === undefined ? '' : JSON.stringify(body) })
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
  // a member the proof holds offline: their device can't reach the server at all
  if (offline.has(u.id)) return route.abort('internetdisconnected')
  const p = url.pathname
  try {
    if (p === '/auth/v1/user') return json(200, userJson(u))
    if (p === '/auth/v1/token') return json(200, session(u))
    if (p.startsWith('/auth/v1/')) return json(200, {})
    const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(p)
    if (rpc) {
      const args = req.postData() ? JSON.parse(req.postData()) : {}
      calls.push({ who: u.name, fn: rpc[1], at: Date.now() - now, t: Date.now() })
      const r = await callRpc(u, rpc[1], args)
      await fanOut()
      return json(200, r)
    }
    const table = /^\/rest\/v1\/(\w+)$/.exec(p)
    if (table && req.method() === 'GET') return json(...(await readTable(u, table[1], url, req.headers().accept ?? '')))
    // table writes: the chat never makes one
    if (table) return json(201, [])
    return json(404, { message: `${p} is not in the proof backend` })
  } catch (e) {
    return json(400, { code: e.code ?? 'P0001', message: e.message, details: null, hint: null })
  }
}

/** live sockets: { ws, u, topics } */
const sockets = new Set()
/** members whose socket the proof is holding down */
const offline = new Set()
const broadcasts = []

/** Sends every new realtime.messages row to the sockets joined to its topic, as Supabase Realtime would. */
async function fanOut() {
  const rows = await t.sql(`select id, topic, event, payload from realtime.messages where id > $1 and event is not null order by id`, [lastBroadcast])
  for (const r of rows) {
    lastBroadcast = Math.max(lastBroadcast, Number(r.id))
    const topic = `realtime:${r.topic}`
    let heard = 0
    for (const s of sockets) {
      if (!s.topics.has(topic)) continue
      s.ws.send(JSON.stringify([null, null, topic, 'broadcast', { type: 'broadcast', event: r.event, payload: r.payload }]))
      heard++
    }
    broadcasts.push({ topic: r.topic, event: r.event, heard, at: Date.now() - now })
  }
}

function socket(ws, u) {
  if (offline.has(u.id)) return void ws.close({ code: 4000, reason: 'held down by the proof' })
  const s = { ws, u, topics: new Set() }
  sockets.add(s)
  ws.onClose(() => sockets.delete(s))
  ws.onMessage(async (raw) => {
    const [joinRef, ref, topic, event, payload] = JSON.parse(String(raw))
    const reply = (response, status = 'ok') => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status, response }]))
    if (event === 'heartbeat') return reply({})
    if (event === 'phx_join') {
      const sub = String(topic).replace(/^realtime:/, '')
      if (payload?.config?.private && !(await t.canJoin(u, sub))) return reply({ reason: 'Unauthorized' }, 'error')
      s.topics.add(topic)
      return reply({ postgres_changes: [] })
    }
    if (event === 'phx_leave') {
      s.topics.delete(topic)
      return reply({})
    }
  })
}

function drop(u) {
  offline.add(u.id)
  for (const s of sockets) if (s.u === u) s.ws.close({ code: 4000, reason: 'dropped by the proof' })
}

// ---------------------------------------------------------------------------
// the two members
// ---------------------------------------------------------------------------

const errors = []
const pressFallbacks = []
const touchNotes = []
const steps = []
const shots = []
let failed = false

function check(ok, what, detail) {
  steps.push({ ok: !!ok, what, ...(detail === undefined ? {} : { detail }) })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`)
  if (!ok) failed = true
}

async function until(fn, ms = STEP_MS, every = 100) {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > end) return null
    await new Promise((r) => setTimeout(r, every))
  }
}

async function shot(page, name) {
  const path = join(out, name)
  await page.screenshot({ path, timeout: 120_000 })
  shots.push(path)
}

async function member(browser, u, options) {
  const ctx = await browser.newContext(options)
  await ctx.addInitScript(
    ([key, s]) => {
      try {
        localStorage.setItem(key, s)
        localStorage.setItem('pos.slowOk', '1')
      } catch {}
    },
    [STORAGE_KEY, JSON.stringify(session(u))],
  )
  await ctx.route(`${API}/**`, (route) => answer(route, u))
  await ctx.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => socket(ws, u))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${u.name}: ${e.message}`))
  return page
}

async function enter(page) {
  await page.goto(`${base}/?q=low`, { timeout: LOAD_MS })
  await page.waitForSelector('.intro--ready', { timeout: LOAD_MS })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: LOAD_MS })
  await page.waitForFunction(
    () => {
      const intro = document.querySelector('.intro')
      return !intro || getComputedStyle(intro).opacity === '0'
    },
    null,
    { timeout: LOAD_MS, polling: 500 },
  )
}

// A real tap or click when Playwright's trial says it would reach the element. Otherwise the element's own click is
// used and the reason (what is on top, the element's position, the trial's log) goes to proof.json. Under
// SwiftShader with two pages a frame can take seconds, and Playwright's stable / hit-target checks and the tray's
// slide-in wait on frames, so the trial gets a long timeout.
async function press(page, touch, sel) {
  const el = await page.waitForSelector(sel, { timeout: STEP_MS })
  const top = await el.evaluate((x) => {
    const r = x.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    if (!hit || x.contains(hit)) return null
    const chain = []
    for (let n = hit; n && chain.length < 4; n = n.parentElement) chain.push(`${n.tagName.toLowerCase()}${n.className && typeof n.className === 'string' ? `.${n.className.trim().split(/\s+/).join('.')}` : ''}`)
    return chain.join(' < ')
  })
  let trial = null
  if (!top) await (touch ? el.tap({ trial: true, timeout: 45_000 }) : el.click({ trial: true, timeout: 45_000 })).catch((e) => (trial = e.message))
  if (!top && !trial) return touch ? el.tap() : el.click()
  const rect = await el.evaluate((x) => {
    const r = x.getBoundingClientRect()
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, vh: innerHeight }
  })
  pressFallbacks.push({ sel, rect, why: top ? `${top} is on top` : trial.slice(0, 1500) })
  await el.evaluate((x) => x.click())
}

async function openChat(page, touch) {
  // C opens Connections on a keyboard, as players do while the mouse looks around; a phone taps the bell
  if (!touch) await page.keyboard.press('c')
  else await press(page, touch, 'button[aria-label^="Connections"]')
  await page.waitForSelector(`.cn-row[data-id="${conn}"]`, { timeout: STEP_MS })
  await press(page, touch, `.cn-row[data-id="${conn}"]`)
  await page.waitForFunction((n) => document.querySelectorAll('.ch-list .ch-msg').length >= n, history.length, { timeout: LOAD_MS, polling: 250 })
}

/** What the tick under Ana's last message says. */
const lastTick = (page) => page.evaluate(() => [...document.querySelectorAll('.ch-msg--me .ch-tick')].at(-1)?.getAttribute('aria-label') ?? null)

async function send(page, body) {
  await page.fill('.ch-input', body)
  await page.press('.ch-input', 'Enter')
}

const setHidden = (page, hidden) =>
  page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

const chrome = chromePath()
const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})

let desk
let phone
try {
  desk = await member(browser, ana, { viewport: { width: 1280, height: 800 } })
  phone = await member(browser, ben, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })

  // Ben's phone, then Ana's laptop, come into the city (one at a time: SwiftShader shares one GPU process)
  await enter(phone)
  await enter(desk)

  // 1. Ana opens the chat: three days of history under day separators
  await openChat(desk, false)
  const days = await desk.$$eval('.ch-day', (els) => els.map((e) => e.textContent?.trim()))
  check(days.length === 3 && days[1] === 'YESTERDAY' && days[2] === 'TODAY', 'day separators split the history by city day', days)
  await shot(desk, '01-desktop-history.png')
  await desk.$$eval('.ch-day', (els) => els.at(-2)?.scrollIntoView({ block: 'center' }))
  await shot(desk, '01b-desktop-separators.png')
  await desk.$eval('.ch-list', (el) => (el.scrollTop = el.scrollHeight))

  // 2. Ben's phone is offline (his chat not opened): Ana's message is sent, not delivered
  drop(ben)
  await phone.waitForTimeout(800)
  const m1 = 'Running 5 min late, save me a seat?'
  await send(desk, m1)
  const ticks1 = new Set()
  const sent = await until(async () => {
    const tk = await lastTick(desk)
    if (tk) ticks1.add(tk)
    return tk === 'Sent' && tk
  })
  check(sent === 'Sent', 'with Ben offline, the tick says Sent', [...ticks1])
  await desk.waitForTimeout(1500)
  check((await lastTick(desk)) === 'Sent' && !(await msgByBody(m1)).delivered_at, 'and stays Sent while nobody received it')
  await shot(desk, '02-desktop-sent.png')

  // 3. Ben's phone comes back (chat still not opened): it catches up and acknowledges it, delivered not seen
  offline.delete(ben.id)
  const back1 = Date.now()
  const delivered = await until(async () => (await lastTick(desk)) === 'Delivered')
  const r1 = await msgByBody(m1)
  check(delivered && r1.delivered_at && !r1.seen_at, 'Ben back online (chat unopened) turns it Delivered, not Seen', {
    ...r1,
    seconds: (Date.now() - back1) / 1000,
  })
  await phone.waitForTimeout(2000)
  check(!(await msgByBody(m1)).seen_at, 'an unopened chat never marks seen')
  await shot(desk, '03-desktop-delivered.png')
  await shot(phone, '03-phone-city.png')

  // 4. Ben opens the chat: the message is on his screen, so it is Seen
  await openChat(phone, true)
  const seen = await until(async () => (await lastTick(desk)) === 'Seen')
  const seenLine = await desk.$eval('.ch-seen', (e) => e.textContent).catch(() => null)
  check(seen && (await msgByBody(m1)).seen_at, 'Ben opening the chat turns it Seen', { seenLine })
  await shot(desk, '04-desktop-seen.png')
  await shot(phone, '04-phone-thread.png')

  // 5. Ben's tab is hidden with the chat open: delivered, never seen, until the tab comes back
  await setHidden(phone, true)
  const m2 = 'Got us a table near stall 10.'
  await send(desk, m2)
  check(await until(async () => (await msgByBody(m2))?.delivered_at), 'with Ben’s tab hidden, the new message is delivered')
  await phone.waitForTimeout(2500)
  check(!(await msgByBody(m2)).seen_at && (await lastTick(desk)) === 'Delivered', 'a hidden tab never marks seen')
  await setHidden(phone, false)
  check(await until(async () => (await msgByBody(m2))?.seen_at, 10_000), 'the tab coming back marks it seen')

  // 6. Typing: Ana types, Ben sees it, and it goes about 6 s after her last typing event (no screenshot in between:
  // a SwiftShader screenshot can take longer than that)
  const typingShows = async (text) => {
    await desk.focus('.ch-input')
    await desk.keyboard.type(text, { delay: 120 })
    return until(() => phone.$('.ch-typing'), 10_000)
  }
  const shown = await typingShows('On my way, just')
  const typingText = shown ? await shown.textContent() : null
  check(!!shown && /ANA IS TYPING/.test(typingText ?? ''), 'Ben sees Ana typing', typingText)
  await until(async () => !(await phone.$('.ch-typing')), 15_000, 100)
  const goneAt = Date.now()
  const lastTyping = calls.filter((c) => c.fn === 'send_typing').at(-1)?.t ?? goneAt
  const after = (goneAt - lastTyping) / 1000
  check(after > 5 && after < 8, 'typing disappears on its own about 6 s after her last typing event', { seconds: after })
  await desk.fill('.ch-input', '')
  await desk.waitForTimeout(3100)
  check(!!(await typingShows('See you in')), 'typing shows again on the next burst')
  await shot(phone, '05-phone-typing.png')
  await desk.fill('.ch-input', '')

  // 7. Ben scrolls up to read: a new message stays unseen behind "↓ NEW MESSAGE" until he jumps
  await phone.$eval('.ch-list', (el) => {
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll'))
  })
  await phone.waitForTimeout(500)
  const m3 = 'Ordered you a kopi siew dai.'
  await send(desk, m3)
  check(await until(async () => (await msgByBody(m3))?.delivered_at), 'scrolled up, Ben still receives it')
  const jump = await until(() => phone.$('.ch-jump'), 10_000)
  check(!!jump, '"↓ NEW MESSAGE" appears while Ben is scrolled up')
  await phone.waitForTimeout(2000)
  check(!(await msgByBody(m3)).seen_at, 'a message scrolled off screen is not seen')
  await shot(phone, '06-phone-jump.png')
  // a real finger on the button: wait until it sits inside the screen, then touch its centre
  const box = await until(async () => {
    const b = await (await phone.$('.ch-jump'))?.boundingBox()
    return b && b.y >= 0 && b.y + b.height <= 844 && b.x >= 0 && b.x + b.width <= 390 && b
  }, 15_000)
  check(!!box, '"↓ NEW MESSAGE" sits inside the phone screen', box)
  const jumpTrial = await (await phone.$('.ch-jump')).tap({ trial: true, timeout: 45_000 }).then(() => 'ok', (e) => e.message.slice(0, 1500))
  touchNotes.push({ sel: '.ch-jump', trial: jumpTrial })
  await phone.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  check(await until(async () => (await msgByBody(m3))?.seen_at, 10_000), 'jumping to it marks it seen')
  check(!(await phone.$('.ch-jump')), 'and the jump button goes')

  // 8. Ben's live channel drops: a message sent meanwhile arrives by catch-up when it reconnects
  drop(ben)
  await phone.waitForTimeout(800)
  const m4 = 'Sent while your connection was down.'
  await send(desk, m4)
  await phone.waitForTimeout(2500)
  const shownEarly = await phone.evaluate((b) => [...document.querySelectorAll('.ch-bubble')].some((e) => e.textContent === b), m4)
  check(!shownEarly && !(await msgByBody(m4)).delivered_at, 'with the channel down the message neither shows nor is delivered')
  offline.delete(ben.id)
  const back = Date.now()
  const caught = await until(
    () => phone.evaluate((b) => [...document.querySelectorAll('.ch-bubble')].some((e) => e.textContent === b), m4),
    45_000,
    250,
  )
  const r4 = await until(async () => {
    const r = await msgByBody(m4)
    return r?.delivered_at && r
  }, 10_000)
  check(caught && r4?.delivered_at, 'on reconnect the missed message arrives by catch-up and is delivered', { seconds: (Date.now() - back) / 1000 })
  const once = await phone.evaluate((b) => [...document.querySelectorAll('.ch-bubble')].filter((e) => e.textContent === b).length, m4)
  check(once === 1, 'and shows once', { copies: once })
  check(await until(async () => (await lastTick(desk)) === 'Seen', 15_000), 'Ana’s tick reaches Seen after the catch-up')

  await shot(desk, '07-desktop-final.png')
  await shot(phone, '07-phone-final.png')
  check(errors.length === 0, 'no page threw', errors)
} catch (e) {
  check(false, `the proof stopped: ${e.message.split('\n')[0]}`)
  for (const [name, page] of [['desk', desk], ['phone', phone]]) await page?.screenshot({ path: join(out, `fail-${name}.png`) }).catch(() => {})
} finally {
  await browser.close()
  await db.close()
}

const receiptCalls = calls.filter((c) => ['ack_messages', 'chat_inbox', 'send_typing'].includes(c.fn))
writeFileSync(
  join(out, 'proof.json'),
  JSON.stringify({ base, conn, ok: !failed, steps, shots, errors, pressFallbacks, touchNotes, calls: receiptCalls, broadcasts: broadcasts.filter((b) => b.event !== 'connections') }, null, 2),
)
console.log(failed ? `chat-proof: FAILED (see ${join(out, 'proof.json')})` : `chat-proof: ok (${shots.length} screenshots in ${out})`)
process.exit(failed ? 1 : 0)
