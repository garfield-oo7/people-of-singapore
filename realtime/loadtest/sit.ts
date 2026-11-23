// LIVE CITY sitting check, against a local room server and a running game (dev). Member A sits on a Raffles
// Place park bench; member B, a second connection to the same room, must hear A seated at that place. A game
// in a browser then draws what B hears, and must show A seated there with the place no longer on offer. A
// third member speaking the format from before sitting must still read as standing.
//
//   npm run dev -- -p 3840                                       (the game)
//   cd realtime && npx wrangler dev --port 3841 --var LOADTEST_SECRET:<secret> --var ALLOWED_ORIGINS:http://localhost:3840
//   cd realtime && npx tsx loadtest/sit.ts --url http://localhost:3841 --game http://localhost:3840 --secret <secret> --out <dir>
//
// The game's own live connection is members only through Supabase, so B is this script, not the game's
// client: everything from the room to the drawn character is real, the sign-in is not.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import WebSocket from 'ws'
import { chromium } from 'playwright-core'
import { Op, decodeServer, encodeHello, encodePos, qPos, qYaw, type Entry } from '../../shared/net/protocol'

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`)
  return i > 0 ? process.argv[i + 1] : d
}
const base = arg('url', 'http://localhost:3841')
const game = arg('game', 'http://localhost:3840')
const secret = arg('secret', '')
const out = arg('out', '.')
const chrome = arg('chrome', process.env.CHROME_PATH ?? '')
const ROOM = 'raffles#1'
mkdirSync(out, { recursive: true })

// the middle place on the park bench at u = 10.5, v = 6 (src/game/sg/raffles/seats.ts), facing the lawn
const PARK_YAW = -0.098
const inPark = (u: number, v: number) => [-2.5 + u * Math.cos(PARK_YAW) + v * Math.sin(PARK_YAW), v * Math.cos(PARK_YAW) - u * Math.sin(PARK_YAW)]
const [SX, SZ] = inPark(10.5, 6)
const SYAW = PARK_YAW + Math.PI / 2 + Math.PI

let failed = false
const check = (name: string, ok: boolean, detail = '') => {
  failed ||= !ok
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`)
}

type Member = { ws: WebSocket; slot: number; uids: Map<number, string>; heard: Entry[] }
function connect(n: number): Promise<Member> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/room/${encodeURIComponent(ROOM)}`, { headers: { Origin: game, 'x-loadtest': secret } })
    ws.binaryType = 'arraybuffer'
    const m: Member = { ws, slot: -1, uids: new Map(), heard: [] }
    ws.on('open', () => ws.send(encodeHello(`loadtest:${secret}:${n}`)))
    ws.on('message', (data: ArrayBuffer) => {
      const msg = decodeServer(data)
      if (msg?.op === Op.Welcome) {
        m.slot = msg.slot
        resolve(m)
      }
      if (msg?.op === Op.Join) for (const p of msg.people) m.uids.set(p.slot, p.uid)
      if (msg?.op === Op.Snap) m.heard.push(...msg.entries)
    })
    ws.on('close', (code) => reject(new Error(`member ${n} closed: ${code}`)))
    ws.on('error', reject)
  })
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const lastFrom = (m: Member, slot: number) => m.heard.filter((e) => e.slot === slot).at(-1)

// --- the room: A sits, B hears it -----------------------------------------------------------------------
const a = await connect(1)
const b = await connect(2)
// the room only tells people who are somewhere: B stands on the lawn, 5 m from the bench
b.ws.send(encodePos({ x: SX - 5, z: SZ, yaw: 0, anim: 0 }))
// A walks up to the bench (a first move may be anywhere), then sits, sending like the game does
a.ws.send(encodePos({ x: SX - 0.7, z: SZ, yaw: SYAW, anim: 0 }))
await wait(300)
const sitA = setInterval(() => a.ws.send(encodePos({ x: SX, z: SZ, yaw: SYAW, anim: 0, sit: true })), 100)
await wait(1200)
const heardA = lastFrom(b, a.slot)
check('B hears A seated at the bench place', !!heardA?.sit && Math.abs(heardA.x - SX) < 0.01 && Math.abs(heardA.z - SZ) < 0.01, JSON.stringify(heardA))
check('B hears which way A faces on the seat', !!heardA && Math.abs(qYaw(heardA.yaw) - qYaw(SYAW)) <= 1, `${heardA?.yaw} vs ${SYAW}`)

// --- a game from before sitting sends the old 7 bytes: flags = anim only -------------------------------------
const c = await connect(3)
const old = new DataView(new ArrayBuffer(7))
old.setUint8(0, Op.Pos)
old.setInt16(1, qPos(SX - 3), true)
old.setInt16(3, qPos(SZ), true)
old.setUint8(5, 0)
old.setUint8(6, 0)
c.ws.send(old.buffer)
await wait(800)
const heardC = lastFrom(b, c.slot)
check('a member on the old format reads as standing', !!heardC && !heardC.sit && Math.abs(heardC.x - (SX - 3)) < 0.01, JSON.stringify(heardC))

// --- the game draws what B hears --------------------------------------------------------------------------
const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  const drawn = () => page.evaluate(() => (window as unknown as { __renderStats?: { frames: number } }).__renderStats?.frames ?? 0)
  const frames = async (n: number) => {
    const start = await drawn()
    const t0 = Date.now()
    while ((await drawn()) < start + n && Date.now() - t0 < 600_000) await page.waitForTimeout(200)
  }
  await page.goto(`${game}/?time=12:00&debug&q=low`, { waitUntil: 'load', timeout: 180_000 })
  await page.waitForSelector('.intro--ready', { timeout: 180_000 })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: 180_000 })
  await frames(4)
  // A is drawn as one of the residents on screen (the game knows members by id; this one is a sample)
  const who = await page.evaluate(() => [...(window as unknown as { __bodies: Map<string, unknown> }).__bodies.keys()].find((id) => id !== 'portal'))
  check('the game has someone to draw A as', !!who, String(who))
  const relay = setInterval(() => {
    const e = lastFrom(b, a.slot)
    if (e && who)
      void page
        .evaluate(
          ([id, e]) => {
            const r = (window as unknown as { __remotes: { add: (id: string) => void; push: (id: string, e: unknown) => void } }).__remotes
            r.add(id)
            r.push(id, e)
          },
          [who, e] as const,
        )
        .catch(() => {})
  }, 100)
  // stand on the lawn side, along the bench from A, with the camera behind you looking back along it
  const [px, pz] = inPark(8.6, 9.2)
  const cam = [-Math.cos(PARK_YAW) * 0.55 + Math.sin(PARK_YAW) * 0.84, Math.sin(PARK_YAW) * 0.55 + Math.cos(PARK_YAW) * 0.84]
  await page.evaluate(
    ([x, z, yaw]) => (window as unknown as { __dob: { teleport: (x: number, z: number, yaw: number, p: number) => void } }).__dob.teleport(x, z, yaw, 0.2),
    [px, pz, Math.atan2(cam[0], cam[1])] as const,
  )
  await frames(16)
  const seen = await page.evaluate(
    ([id, x, z]) => {
      const w = window as unknown as { __bodies: Map<string, { x: number; z: number }>; __sit: { places: () => { x: number; z: number; free: boolean }[] } }
      const body = w.__bodies.get(id)
      const place = w.__sit.places().find((p) => Math.hypot(p.x - x, p.z - z) < 0.05)
      return { body: body && { x: body.x, z: body.z }, placeFree: place?.free ?? null, prompt: document.querySelector('.prompt')?.textContent ?? null }
    },
    [who!, SX, SZ] as const,
  )
  check('the game draws A on the bench place', !!seen.body && Math.hypot(seen.body.x - SX, seen.body.z - SZ) < 0.05, JSON.stringify(seen.body))
  check("A's place is no longer offered", seen.placeFree === false, `free: ${seen.placeFree}, prompt: ${seen.prompt}`)
  await page.screenshot({ path: join(out, 'live-seated.png') })
  clearInterval(relay)
  check('the page threw nothing', errors.length === 0, errors.join(' | '))
} finally {
  await browser.close()
  clearInterval(sitA)
  for (const m of [a, b, c]) m.ws.close()
}
process.exit(failed ? 1 : 0)
