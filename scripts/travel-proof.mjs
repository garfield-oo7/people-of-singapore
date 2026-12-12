#!/usr/bin/env node
// Proves the walk-to trip in the real app: walks to a hand-placed place in Raffles Place, to a person
// there (Find someone → GO), and to a person in Tanjong Pagar through the portal, screenshotting every
// stage and logging the banner and the shared route at each. Also checks WASD skip / X stop and the
// refusal toast for a place outside the district.
//
//   node scripts/travel-proof.mjs <dev-base-url> <out-dir> [--chrome PATH]
//
// Needs `npm run dev` (the dev-only window hooks __game, __travel, __dob). Prints one JSON line
// per screenshot and exits non-zero when a stage never comes, the banner or route is wrong, or the page
// throws. SwiftShader can take seconds per frame (and per screenshot) over the city, so a screenshot may
// land after its stage has ended: every row records the stage it really shows, and the checks run on
// the stage and banner changes recorded in the page as they happen, not on the screenshots.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const STAGE_MS = 900_000 // SwiftShader on a shared machine can take seconds per frame
const args = process.argv.slice(2)
const ci = args.indexOf('--chrome')
const chrome = ci >= 0 ? args.splice(ci, 2)[1] : (process.env.CHROME_PATH ?? findChrome())
if (args.length !== 2) {
  console.error('usage: node scripts/travel-proof.mjs <dev-base-url> <out-dir> [--chrome PATH]')
  process.exit(2)
}
const base = args[0].replace(/\/$/, '')
const out = resolve(args[1])
mkdirSync(out, { recursive: true })

function findChrome() {
  const root = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(root)) return null
  const builds = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const b of builds) if (existsSync(join(root, b, 'chrome-linux64/chrome'))) return join(root, b, 'chrome-linux64/chrome')
  return null
}

const log = []
const fail = (msg) => {
  throw new Error(msg)
}

/** What the player sees and what the map would draw, right now. */
const snapshot = (page) =>
  page.evaluate(() => {
    const g = window.__game.getState()
    const r = window.__travel.route.getState()
    const text = (sel) => document.querySelector(sel)?.textContent?.trim() ?? null
    return {
      district: g.district,
      stage: g.trackStage,
      travel: g.travel?.stage ?? null,
      target: g.trip?.target ?? null,
      via: g.trip?.via ?? null,
      banner: { tag: text('.tracker-tag'), name: text('.tracker-name'), dist: text('.tracker-dist'), hint: text('.tracker-hint') },
      card: g.travel ? { kicker: text('.warp-card-kicker'), title: text('.warp-card-title'), n: text('.warp-card-n') } : null,
      toast: g.toast?.msg ?? null,
      route: { target: r.target?.kind ?? null, points: r.points.length, at: r.at && r.at.map((v) => +v.toFixed(1)) },
      me: window.__dob.pos(),
    }
  })

async function shot(page, name, extra = {}) {
  const s = await snapshot(page)
  const png = join(out, `${name}.png`)
  // finish entrance animations: on a slow frame the first shot after the banner mounts catches it at opacity 0
  await page.screenshot({ path: png, timeout: 120_000, animations: 'disabled' })
  const row = { name, png, ...s, ...extra }
  log.push(row)
  console.log(JSON.stringify(row))
  return row
}

const waitFor = (page, fn, arg, what) =>
  page.waitForFunction(fn, arg, { timeout: STAGE_MS, polling: 50 }).catch(() => fail(`timed out waiting for ${what}`))
const ORDER = ['fly', 'hold', 'walk', 'found']
/** This stage or a later one of the same trip (a slow screenshot can outlast a 1.6 s hold). */
const stageIs = (page, stage) =>
  waitFor(page, ([s, order]) => order.indexOf(window.__game.getState().trackStage) >= order.indexOf(s), [stage, ORDER], `stage ${stage}`)
const tripOver = (page) => waitFor(page, () => !window.__game.getState().trip, null, 'the trip to end')

/** Records every stage, travel and banner change in the page as it happens. */
const record = (page) =>
  page.evaluate(() => {
    window.__seen = []
    const at = () => performance.now() / 1000
    window.__game.subscribe((s, p) => {
      if (s.trackStage !== p.trackStage || s.travel?.stage !== p.travel?.stage || s.district !== p.district) {
        // Earlier store subscribers can take a frame before this recorder runs.
        const t = s.trackStage && s.trackStage !== p.trackStage ? s.trackT0 / 1000 : at()
        window.__seen.push({ t, stage: s.trackStage, travel: s.travel?.stage ?? null, district: s.district, via: s.trip?.via ?? null })
      }
    })
    window.__travel.route.subscribe((r) => {
      if (window.__game.getState().trackStage === 'walk' && r.points.length >= 2)
        window.__seen.push({ t: at(), walkingRoute: r.target?.kind })
    })
    let last = ''
    new MutationObserver(() => {
      const tag = document.querySelector('.tracker-tag')?.textContent ?? null
      const name = document.querySelector('.tracker-name')?.textContent ?? null
      const hint = document.querySelector('.tracker-hint')?.textContent ?? null
      const key = `${tag}|${name}|${hint}`
      if (key !== last) window.__seen.push({ t: at(), banner: { tag, name, hint } })
      last = key
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
/** The changes recorded since the last call. */
const drain = (page) => page.evaluate(() => window.__seen.splice(0))

/** Screenshots each stage of the running trip as it comes; returns the rows and what the page recorded. */
async function stages(page, prefix) {
  const rows = {}
  for (const s of ORDER) {
    await stageIs(page, s)
    rows[s] = await shot(page, `${prefix}-${s}`)
  }
  await tripOver(page)
  rows.end = await shot(page, `${prefix}-end`)
  return { rows, seen: await drain(page) }
}

/** The stages in order and how long each lasted (s), and the banner kicker at each, from the recording. */
function summary(seen) {
  const stages = seen.filter((e) => 'stage' in e)
  const out = []
  for (let i = 0; i < stages.length; i++) {
    const e = stages[i]
    const before = seen.filter((b) => b.banner && b.t < e.t).at(-1)
    const during = seen.filter((b) => b.banner && b.t >= e.t && (!stages[i + 1] || b.t < stages[i + 1].t))
    // a banner that didn't change as the stage flipped is still the one on screen
    const tags = (during.length ? during : before ? [before] : []).map((b) => b.banner.tag)
    out.push({ stage: e.stage, travel: e.travel, district: e.district, secs: stages[i + 1] ? +(stages[i + 1].t - e.t).toFixed(2) : null, tags: [...new Set(tags)] })
  }
  return out
}

const expect = (cond, msg) => cond || fail(msg)
const stageRow = (sum, stage) => sum.find((r) => r.stage === stage) ?? fail(`no ${stage} stage in ${JSON.stringify(sum)}`)
/** The kicker shown during a stage (the banner re-renders as the stage flips; the last one is what stayed up). */
const tagOf = (sum, stage) => stageRow(sum, stage).tags.at(-1)

async function findAndGo(page, name) {
  await page.keyboard.press('KeyF')
  await page.waitForSelector('.find-input input', { timeout: 60_000 })
  await page.fill('.find-input input', name)
  await page.waitForTimeout(300)
  await shot(page, `find-${name.split(' ')[0].toLowerCase()}`)
  await page.keyboard.press('Enter')
}

const browser = await chromium.launch({
  headless: true,
  ...(chrome ? { executablePath: chrome } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
let code = 0
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1')) // SwiftShader: ENTER ANYWAY (hud/BootCheck.tsx)
  page.setDefaultTimeout(STAGE_MS)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  await page.goto(`${base}/?time=12:00&q=low`, { waitUntil: 'load', timeout: 300_000 })
  await page.waitForSelector('.intro--ready', { timeout: 300_000 })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district', { timeout: 120_000 })
  await waitFor(page, () => window.__game.getState().phase === 'play' && window.__dob && window.__travel, null, 'the game')
  await waitFor(page, () => {
    const intro = document.querySelector('.intro')
    return !intro || getComputedStyle(intro).opacity === '0'
  }, null, 'the intro to fade')
  // start each trip a short walk away: SwiftShader on a shared machine walks at a few frames a second
  const teleport = (x, z, yaw) => page.evaluate(([x, z, yaw]) => window.__dob.teleport(x, z, yaw), [x, z, yaw])
  await teleport(-2, -12, 0)
  await page.waitForTimeout(2000)
  await record(page)

  /** A real place from placesOf(), and where walk-to will stop for it (its nearest reachable point). */
  const place = (id) =>
    page.evaluate((id) => {
      const p = window.__travel.places('raffles').find((q) => q.id === id)
      return p && { ...p, stop: window.__travel.approach(p.district, p.x, p.z) }
    }, id)
  const exitB = (await place('hand:raffles-mrt-b')) ?? fail('no hand:raffles-mrt-b in placesOf(raffles)')
  const tower = (await place('osm:w106193388')) ?? fail('no BNI Tower (osm:w106193388) in placesOf(raffles)')

  /** Walks to a real place and checks the banners, timings, route and where you stopped. */
  async function walkToPlace(p, prefix) {
    await page.evaluate((p) => window.__travel.goTo({ kind: 'place', place: { id: p.id, district: p.district, name: p.name, kind: p.kind, x: p.x, z: p.z, rank: p.rank } }), p)
    const { rows, seen } = await stages(page, prefix)
    const sum = summary(seen)
    const me = rows.found.me
    const fromStop = Math.hypot(me[0] - p.stop[0], me[2] - p.stop[1])
    const fromPlace = Math.hypot(me[0] - p.x, me[2] - p.z)
    console.log(JSON.stringify({ trip: `place ${p.name}`, place: [p.x, p.z], stop: p.stop, ended: [me[0], me[2]], fromStop: +fromStop.toFixed(1), fromPlace: +fromPlace.toFixed(1), stages: sum }))
    expect(sum.map((r) => r.stage).join() === 'fly,hold,walk,found,', `${p.name} stages ${JSON.stringify(sum)}`)
    expect(stageRow(sum, 'hold').secs >= 1.6 && stageRow(sum, 'found').secs >= 2.2, `${p.name} timings ${JSON.stringify(sum)}`)
    expect(tagOf(sum, 'fly') === 'HEADING TO' && tagOf(sum, 'hold') === 'HEADING TO' && tagOf(sum, 'walk') === 'HEADING TO' && tagOf(sum, 'found') === 'FOUND', `${p.name} banners ${JSON.stringify(sum)}`)
    expect(seen.some((e) => e.walkingRoute === 'place'), `${p.name} never published a walking route`)
    expect(fromStop < 2.6, `${p.name}: ended ${fromStop.toFixed(1)} m from its reachable point`)
    expect(rows.end.route.target === null && rows.end.route.points === 0, 'route cleared after the trip')
  }

  // 1 · real places: the hand-placed MRT Exit B, and BNI Tower, a tower with a mapped lobby
  await walkToPlace(exitB, '1-place')
  await teleport(18.9, 18.9, -2.3) // across the park from BNI Tower
  await page.waitForTimeout(2000)
  await walkToPlace(tower, '1b-tower')

  // 2 · a person here, through Find someone → GO
  await findAndGo(page, 'MARCUS LIM')
  const { seen: hereSeen } = await stages(page, '2-person')
  const p2 = summary(hereSeen)
  console.log(JSON.stringify({ trip: 'person', stages: p2 }))
  expect(p2[0].stage === 'fly' && p2[0].tags.includes('LOCATING') && tagOf(p2, 'hold') === 'LOCATING', `person locating ${JSON.stringify(p2)}`)
  expect(tagOf(p2, 'walk') === 'HEADING TO' && tagOf(p2, 'found') === 'FOUND', `person banners ${JSON.stringify(p2)}`)
  expect(hereSeen.some((e) => e.banner?.name === 'MARCUS LIM'), 'banner names Marcus')

  // 3 · WASD skips the fly-over, X stops; a place outside the district is refused
  await page.evaluate((p) => window.__travel.goTo({ kind: 'place', place: p }), exitB)
  await stageIs(page, 'fly')
  await page.keyboard.press('KeyW')
  await stageIs(page, 'walk')
  const skipped = summary(await drain(page))
  expect(skipped.at(-1).stage === 'walk' && !skipped.some((r) => r.stage === 'hold'), `W skipped the fly-over ${JSON.stringify(skipped)}`)
  await shot(page, '3-skipped-to-walk')
  await page.keyboard.press('KeyX')
  await tripOver(page)
  const stopped = await shot(page, '3-stopped')
  expect(stopped.route.target === null && stopped.banner.tag === null, 'X stopped the trip and cleared the route')
  await page.evaluate(() => window.__travel.goTo({ kind: 'place', place: { id: 'test:mbs', district: 'raffles', name: 'Marina Bay Sands', kind: 'landmark', x: 400, z: 0, rank: 9 } }))
  const refused = await shot(page, '3-refused')
  expect(refused.target === null && /MARINA BAY SANDS/.test(refused.toast ?? ''), `refusal ${refused.toast}`)

  // 4 · someone in Tanjong Pagar: to the portal, through, then to them
  await drain(page)
  await teleport(-12.6, 37.6, 1.6) // along Portal Walk, facing the portal
  await page.waitForTimeout(2000)
  await findAndGo(page, 'TAN WEI LING')
  for (const s of ['fly', 'hold', 'walk']) {
    await stageIs(page, s)
    await shot(page, `4-portal-${s}`)
  }
  await waitFor(page, () => window.__game.getState().travel?.stage === 'card', null, 'the arrival card')
  const card = await shot(page, '4-travel-card')
  expect(card.card.kicker === 'ARRIVING IN' && card.card.title === 'TANJONG PAGAR', `card ${JSON.stringify(card.card)}`)
  await waitFor(page, () => ['reveal', undefined].includes(window.__game.getState().travel?.stage), null, 'the reveal')
  await shot(page, '4-travel-reveal')
  const legSeen = await drain(page)
  const leg = summary(legSeen)
  console.log(JSON.stringify({ trip: 'portal leg', stages: leg }))
  expect(leg.filter((r) => r.stage && r.district === 'raffles').every((r) => r.tags.every((t) => t === 'TO THE PORTAL → TANJONG PAGAR')), `portal leg banners ${JSON.stringify(leg)}`)
  expect(['cover', 'card', 'reveal'].every((s) => leg.some((r) => r.travel === s)), `the wipe ${JSON.stringify(leg)}`)
  const { rows: there, seen: thereSeen } = await stages(page, '4-tp-person')
  // the slow reveal screenshot can let the trip there start before the leg's recording was drained
  const p4 = summary([...legSeen, ...thereSeen]).filter((r) => r.district === 'tanjongpagar' && r.stage)
  console.log(JSON.stringify({ trip: 'person in Tanjong Pagar', stages: p4 }))
  expect(there.found.district === 'tanjongpagar' && there.found.via === null, `after arrival ${JSON.stringify(there.found)}`)
  expect(tagOf(p4, 'walk') === 'HEADING TO' && tagOf(p4, 'found') === 'FOUND' && [...legSeen, ...thereSeen].some((e) => e.banner?.name === 'TAN WEI LING'), `found her ${JSON.stringify(p4)}`)

  if (errors.length) fail(`the page threw: ${errors.join(' | ')}`)
} catch (e) {
  console.error(`travel proof FAILED: ${e.message}`)
  code = 1
} finally {
  writeFileSync(join(out, 'log.json'), JSON.stringify(log, null, 2))
  await browser.close()
}
process.exit(code)
