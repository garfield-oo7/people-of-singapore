// The world the chat proofs run in (parity U6): a production build of the app, two signed-in members, and a
// stand-in for Supabase. Playwright answers every request to SUPABASE_URL from an in-process database: PGlite with
// every migration in supabase/migrations, the stand-ins and caller roles of scripts/check-migrations. Realtime's
// websocket is answered from the broadcasts those migrations write (realtime.messages), with the join check run as
// the caller. The SQL, the row-level security and the broadcasts are the real ones; only the HTTP and socket
// transport is a stand-in. Used by scripts/chat-proof.mjs and scripts/chat-proof-seen.mjs.

import { PGlite } from '@electric-sql/pglite'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { harness } from '../check-migrations/harness.mjs'

const API = 'http://127.0.0.1:3931'
/** supabase-js keeps the session under sb-<first label of the host>-auth-token */
const STORAGE_KEY = 'sb-127-auth-token'
export const STEP_MS = 60_000
/** a page entering the city; CHAT_PROOF_LOAD_MS raises it on a loaded machine */
export const LOAD_MS = Number(process.env.CHAT_PROOF_LOAD_MS) || 240_000

/** <base-url> <out-dir> [--chrome PATH] [--gpu] from the command line. */
export function args(script) {
  const argv = process.argv.slice(2)
  const chrome = argv.includes('--chrome') ? argv[argv.indexOf('--chrome') + 1] : null
  const [base, outArg] = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--chrome')
  if (!base || !outArg) {
    console.error(`usage: node ${script} <base-url> <out-dir> [--chrome PATH] [--gpu]`)
    process.exit(2)
  }
  const out = resolve(outArg)
  mkdirSync(out, { recursive: true })
  return { base, out, chrome }
}

function chromePath(chromeArg) {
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

/**
 * Builds the database and the transport and launches the browser. `seed({ t, ana, ben, conn, now })` adds rows
 * before the pages load. Returns what the proof steps use.
 */
export async function world({ base, out, chrome: chromeArg, seed }) {
let held = false
// ---------------------------------------------------------------------------
// the database: every migration, two members, a match with three days of history
// ---------------------------------------------------------------------------

const ROOT = resolve(import.meta.dirname, '../..')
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
await seed?.({ t, ana, ben, conn, now })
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
      calls.push({ who: u.name, fn: rpc[1], at: Date.now() - now, t: Date.now(), ...(Array.isArray(args.p_ids) ? { n: args.p_ids.length } : {}) })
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
/** members the proof holds offline: no HTTP, no socket */
const offline = new Set()
/** members whose socket alone the proof holds down (HTTP still works) */
const wsDown = new Set()
const broadcasts = []

/** Sends every new realtime.messages row to the sockets joined to its topic, as Supabase Realtime would. */
async function fanOut() {
  // a proof replaying broadcasts in its own order holds the automatic ones back
  if (held) return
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
  if (offline.has(u.id) || wsDown.has(u.id)) return void ws.close({ code: 4000, reason: 'held down by the proof' })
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
  // gone at once: a broadcast sent before the close event lands must not count as heard
  for (const s of sockets)
    if (s.u === u) {
      sockets.delete(s)
      s.ws.close({ code: 4000, reason: 'dropped by the proof' })
    }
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

async function enter(page, query = '') {
  await page.goto(`${base}/?q=low${query}`, { timeout: LOAD_MS })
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
const chrome = chromePath(chromeArg)
const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: process.argv.includes('--gpu') ? ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})

function finish(name, extra = {}) {
  writeFileSync(join(out, name), JSON.stringify({ base, conn, ok: !failed, steps, shots, errors, pressFallbacks, touchNotes, ...extra }, null, 2))
  return !failed
}

return {
  t, db, browser, ana, ben, conn, history, now, calls, broadcasts, sockets, offline, wsDown,
  msgByBody, drop, member, enter, press, openChat, lastTick, send, setHidden, check, until, shot, finish,
  errors, pressFallbacks, touchNotes, shots, steps,
  hold: (on) => {
    held = on
  },
  fanOut,
  get failed() {
    return failed
  },
}
}
