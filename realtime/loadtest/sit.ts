// LIVE CITY sitting check, against a local room server and a running game (dev). Member A sits on a Raffles
// Place seat (the free place nearest the spawn, read from the game); member B, a second connection to the same
// room, must hear A seated at that place. A game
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

let failed = false
const check = (name: string, ok: boolean, detail = '') => {
  failed ||= !ok
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`)
}

type Member = {
  ws: WebSocket
  slot: number
  uids: Map<number, string>
  heard: Entry[]
}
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

// --- the game draws what B hears --------------------------------------------------------------------------
const members: Member[] = []
let sitA: ReturnType<typeof setInterval> | undefined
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
  await page.goto(`${game}/?time=12:00&debug&q=low`, {
    waitUntil: 'load',
    timeout: 180_000,
  })
  await page.waitForSelector('.intro--ready', { timeout: 180_000 })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: 180_000 })
  await frames(4)
  // the seat: the free place nearest the spawn with room in front (dev hook, src/game/sit/occupancy.ts)
  const seat = await page.evaluate(() => {
    const w = window as unknown as {
      __dob: { pos: () => number[] }
      __sit: {
        places: () => {
          x: number
          z: number
          yaw: number
          free: boolean
          stand: number[] | null
        }[]
      }
    }
    const [x, , z] = w.__dob.pos()
    // (no named helpers in here: tsx wraps them in a __name() the page doesn't have)
    return w.__sit
      .places()
      .filter((p) => p.free && !!p.stand && (p.stand[0] - p.x) * Math.sin(p.yaw) + (p.stand[1] - p.z) * Math.cos(p.yaw) > 0.5)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]
  })
  if (!seat) throw new Error('Raffles Place has no free seat with room in front')
  const SX = seat.x
  const SZ = seat.z
  const SYAW = seat.yaw
  const [FX, FZ] = [Math.sin(SYAW), Math.cos(SYAW)]

  // --- the room: A sits, B hears it -----------------------------------------------------------------------
  const a = await connect(1)
  const b = await connect(2)
  members.push(a, b)
  // the room only tells people who are somewhere: B stands 5 m in front of the seat
  b.ws.send(encodePos({ x: SX + FX * 5, z: SZ + FZ * 5, yaw: 0, anim: 0 }))
  // A walks up to the seat (a first move may be anywhere), then sits, sending like the game does
  a.ws.send(encodePos({ x: SX + FX * 0.7, z: SZ + FZ * 0.7, yaw: SYAW, anim: 0 }))
  await wait(300)
  sitA = setInterval(() => a.ws.send(encodePos({ x: SX, z: SZ, yaw: SYAW, anim: 0, sit: true })), 100)
  await wait(1200)
  const heardA = lastFrom(b, a.slot)
  check('B hears A seated at the seat place', !!heardA?.sit && Math.abs(heardA.x - SX) < 0.01 && Math.abs(heardA.z - SZ) < 0.01, JSON.stringify(heardA))
  check('B hears which way A faces on the seat', !!heardA && Math.abs(qYaw(heardA.yaw) - qYaw(SYAW)) <= 1, `${heardA?.yaw} vs ${SYAW}`)

  // --- a game from before sitting sends the old 7 bytes: flags = anim only -------------------------------------
  const c = await connect(3)
  members.push(c)
  const old = new DataView(new ArrayBuffer(7))
  old.setUint8(0, Op.Pos)
  old.setInt16(1, qPos(SX + FX * 3), true)
  old.setInt16(3, qPos(SZ + FZ * 3), true)
  old.setUint8(5, 0)
  old.setUint8(6, 0)
  c.ws.send(old.buffer)
  await wait(800)
  const heardC = lastFrom(b, c.slot)
  check('a member on the old format reads as standing', !!heardC && !heardC.sit && Math.abs(heardC.x - qPos(SX + FX * 3) / 100) < 0.01, JSON.stringify(heardC))

  // A is drawn as one of the residents on screen (the game knows members by id; this one is a sample)
  const who = await page.evaluate(() => [...(window as unknown as { __bodies: Map<string, unknown> }).__bodies.keys()].find((id) => id !== 'portal'))
  check('the game has someone to draw A as', !!who, String(who))
  const relay = setInterval(() => {
    const e = lastFrom(b, a.slot)
    if (e && who)
      void page
        .evaluate(
          ([id, e]) => {
            const r = (
              window as unknown as {
                __remotes: {
                  add: (id: string) => void
                  push: (id: string, e: unknown) => void
                }
              }
            ).__remotes
            r.add(id)
            r.push(id, e)
          },
          [who, e] as const,
        )
        .catch(() => {})
  }, 100)
  // stand in front of the seat and off to one side, with the camera behind you looking back at A
  const [AX, AZ] = [FZ, -FX] // along the seat
  const [px, pz] = [SX + FX * 1.6 + AX * 1.8, SZ + FZ * 1.6 + AZ * 1.8]
  const cam = [FX * 0.55 + AX * 0.84, FZ * 0.55 + AZ * 0.84]
  await page.evaluate(
    ([x, z, yaw]) =>
      (
        window as unknown as {
          __dob: {
            teleport: (x: number, z: number, yaw: number, p: number) => void
          }
        }
      ).__dob.teleport(x, z, yaw, 0.2),
    [px, pz, Math.atan2(cam[0], cam[1])] as const,
  )
  await frames(16)
  const seen = await page.evaluate(
    ([id, x, z]) => {
      const w = window as unknown as {
        __bodies: Map<string, { x: number; z: number }>
        __sit: { places: () => { x: number; z: number; free: boolean }[] }
      }
      const body = w.__bodies.get(id)
      const place = w.__sit.places().find((p) => Math.hypot(p.x - x, p.z - z) < 0.05)
      return {
        body: body && { x: body.x, z: body.z },
        placeFree: place?.free ?? null,
        prompt: document.querySelector('.prompt')?.textContent ?? null,
      }
    },
    [who!, SX, SZ] as const,
  )
  check('the game draws A on the seat place', !!seen.body && Math.hypot(seen.body.x - SX, seen.body.z - SZ) < 0.05, JSON.stringify(seen.body))
  check("A's place is no longer offered", seen.placeFree === false, `free: ${seen.placeFree}, prompt: ${seen.prompt}`)
  await page.screenshot({ path: join(out, 'live-seated.png'), timeout: 180_000 })
  clearInterval(relay)
  check('the page threw nothing', errors.length === 0, errors.join(' | '))
} finally {
  await browser.close()
  clearInterval(sitA)
  for (const m of members) m.ws.close()
}
process.exit(failed ? 1 : 0)
