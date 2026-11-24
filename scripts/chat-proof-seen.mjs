#!/usr/bin/env node
// Seen means on screen (parity U6, fix round 1). Two signed-in members on desktop, Ana sending and Ben reading,
// in the world of scripts/chat-proof/world.mjs. Every "seen" acknowledgement that leaves Ben's page is recorded
// with what the page looked like at that moment (where the list sat, whether the warp or another panel covered
// it), and the proof fails if one left while the list was off screen or covered.
//
//   R1-R4  the council's review steps: tray closed and reopened with C, another chat open, a tall message 30% and
//          75% on screen, and Ana's tick catching up after her socket drops
//   T      a message taller than the list counts once it fills half the list (it never reaches a quarter of itself)
//   C      search and pause over the open chat: delivered, not seen, until they close
//   W      the district warp over the open chat: delivered, not seen, until it lifts
//   S1     receipts replayed out of order (Seen, Delivered, the message twice): one bubble, tick Seen
//   S2     an older loaded message seen while Ana was offline: Seen after she reconnects, scroll kept
//
//   SUPABASE_URL=http://127.0.0.1:3931 SUPABASE_PUBLISHABLE_KEY=proof npm run build && npx next start -p 3930
//   node scripts/chat-proof-seen.mjs http://127.0.0.1:3930 <out-dir> [--chrome PATH]

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { STEP_MS, args, world } from './chat-proof/world.mjs'

const { base, out, chrome } = args('scripts/chat-proof-seen.mjs')

let conn2
let oldOutgoing
const w = await world({
  base,
  out,
  chrome,
  async seed({ t, ana, ben, conn }) {
    // a second match for Ben, with Cat (R2)
    const cat = await t.user({ name: 'Cat Ng', role: 'Analyst' })
    conn2 = (await t.rpc(cat, 'send_connect_v2', ben.id, 'work', null)).id
    await t.rpc(ben, 'respond_connect_v2', conn2, true)
    await t.rpc(cat, 'send_message', conn2, 'Hi Ben, Cat here.')
    await t.sql(`update public.messages set delivered_at = created_at, seen_at = created_at where connection_id = $1`, [conn2])
    await t.sql(`update public.connections set from_read_at = now(), to_read_at = now(), from_seen_at = now(), to_seen_at = now() where id = $1`, [conn2])
    // an outgoing message of Ana's older than the newest page, Delivered only (S2), under 59 older ones of Ben's
    ;[oldOutgoing] = await t.sql(
      `insert into public.messages (connection_id, sender_id, body, created_at, delivered_at)
       values ($1, $2, 'S2: an older message of yours', now() - interval '6 days', now() - interval '6 days') returning id`,
      [conn, ana.id],
    )
    await t.sql(
      `insert into public.messages (connection_id, sender_id, body, created_at, delivered_at, seen_at)
       select $1, $2, 'Older ' || n, s.at, s.at, s.at from generate_series(1, 59) n
       cross join lateral (select now() - interval '5 days' + n * interval '1 minute' as at) s`,
      [conn, ben.id],
    )
  },
})
const { t, browser, db, ana, ben, conn, calls, sockets, offline, wsDown, errors, broadcasts } = w
const { msgByBody, drop, member, enter, press, openChat, lastTick, setHidden, check, until, shot } = w

// Ben's page: what it looked like when each "seen" acknowledgement left
const INSTRUMENT = () => {
  const f = window.fetch
  window.__seenAcks = []
  window.fetch = function (input, init) {
    try {
      const url = typeof input === 'string' ? input : input.url
      const body = init && init.body ? String(init.body) : ''
      if (url.includes('/rpc/ack_messages') && body.includes('"seen"')) {
        const l = document.querySelector('.ch-list')
        const r = l && l.getBoundingClientRect()
        const g = window.__chatGame?.getState()
        window.__seenAcks.push({
          t: Date.now(),
          ids: JSON.parse(body).p_ids,
          vis: document.visibilityState,
          list: r ? { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) } : null,
          vw: innerWidth,
          vh: innerHeight,
          listOnScreen: !!r && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1,
          warp: !!document.querySelector('.warp-overlay'),
          cover: g ? { travel: !!g.travel, search: g.searchOpen, paused: g.paused, portal: g.portalOpen, card: !!g.openId } : null,
        })
      }
    } catch {}
    return f.apply(this, arguments)
  }
}
const acksFor = async (page, id) => (await page.evaluate(() => window.__seenAcks)).filter((a) => a.ids.includes(id))
const listGeom = (page) =>
  page.evaluate(() => {
    const l = document.querySelector('.ch-list')
    if (!l) return null
    const r = l.getBoundingClientRect()
    return { left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, frac: r.width ? +((Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0))) / r.width).toFixed(2) : 0 }
  })
const say = async (page, body) => {
  await page.fill('.ch-input', body)
  await page.press('.ch-input', 'Enter')
  return until(async () => await msgByBody(body), 20_000)
}
const toBottom = (page) =>
  page.$eval('.ch-list', (el) => {
    el.scrollTop = el.scrollHeight
    el.dispatchEvent(new Event('scroll'))
  })
const game = (page, fn, arg) => page.evaluate(([f, a]) => window.__chatGame.getState()[f](a), [fn, arg])

let snd
let rec
try {
  snd = await member(browser, ana, { viewport: { width: 1280, height: 800 } })
  rec = await member(browser, ben, { viewport: { width: 1280, height: 800 } })
  await rec.addInitScript(INSTRUMENT)
  console.log('entering: Ben')
  await enter(rec, '&perf')
  console.log('entering: Ana')
  await enter(snd)
  console.log('both in the city')
  check(await rec.evaluate(() => !!window.__chatGame), 'Ben’s page exposes the game store under ?perf')
  await openChat(snd, false)
  await openChat(rec, false)
  await rec.waitForTimeout(1500)

  // R1. C closes the tray (the chat stays selected): delivered, not seen; C reopens it and the seen goes only once
  // the list is on screen
  await rec.evaluate(() => document.activeElement && document.activeElement.blur())
  await rec.keyboard.press('c')
  const closed = await until(async () => {
    const g = await listGeom(rec)
    return (!g || g.frac === 0) && (g ?? { gone: true })
  }, 20_000)
  check(!!closed, 'R1 C closes the tray', closed)
  const m1 = 'R1: sent while your tray was closed'
  const r1 = await say(snd, m1)
  check(await until(async () => (await msgByBody(m1))?.delivered_at, 20_000), 'R1 closed tray: delivered')
  await rec.waitForTimeout(3000)
  check(!(await msgByBody(m1)).seen_at, 'R1 closed tray: not seen after 3 s')
  await shot(rec, 'r1-recipient-tray-closed.png')
  // sample where the list sits while the tray slides back in
  const slide = rec.evaluate(
    () =>
      new Promise((done) => {
        const samples = []
        const t0 = performance.now()
        const tick = () => {
          const l = document.querySelector('.ch-list')
          if (l) {
            const r = l.getBoundingClientRect()
            samples.push({ ms: Math.round(performance.now() - t0), left: Math.round(r.left), right: Math.round(r.right) })
          }
          if (performance.now() - t0 < 4000) requestAnimationFrame(tick)
          else done(samples)
        }
        requestAnimationFrame(tick)
      }),
  )
  await rec.keyboard.press('c')
  const seenR1 = await until(async () => (await msgByBody(m1))?.seen_at, 20_000)
  const samples = await slide
  const r1acks = await acksFor(rec, r1.id)
  check(!!seenR1, 'R1 reopening the tray marks it seen')
  check(r1acks.length > 0 && r1acks.every((a) => a.listOnScreen), 'R1 no seen left while the list was sliding in (every ack had the list wholly on screen)', {
    acks: r1acks.map((a) => a.list),
    offscreenFrames: samples.filter((s) => s.right > 1281).length,
    frames: samples.length,
  })

  // R2. Another chat open: delivered, not seen; opening Ana's chat marks it seen
  await rec.keyboard.press('Escape')
  await rec.waitForSelector(`.cn-row[data-id="${conn2}"]`, { timeout: STEP_MS })
  await press(rec, false, `.cn-row[data-id="${conn2}"]`)
  await rec.waitForFunction(() => [...document.querySelectorAll('.ch-bubble')].some((e) => e.textContent === 'Hi Ben, Cat here.'), null, { timeout: STEP_MS })
  const m2 = 'R2: sent while you read Cat’s chat'
  await say(snd, m2)
  check(await until(async () => (await msgByBody(m2))?.delivered_at, 20_000), 'R2 other chat open: delivered')
  await rec.waitForTimeout(3000)
  check(!(await msgByBody(m2)).seen_at, 'R2 other chat open: not seen after 3 s')
  await rec.keyboard.press('Escape')
  await press(rec, false, `.cn-row[data-id="${conn}"]`)
  check(await until(async () => (await msgByBody(m2))?.seen_at, 20_000), 'R2 opening Ana’s chat marks it seen')

  // R3. A tall message 30% on screen is not seen; 75% on screen is
  await rec.waitForTimeout(1000)
  await rec.$eval('.ch-list', (el) => {
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll'))
  })
  await rec.waitForTimeout(800)
  const m3 = ('R3: a long one. ' + 'Lau Pa Sat satay street opens at seven, so if we meet at the clock tower by six forty we can still get a table inside before the queue. '.repeat(3)).trim()
  const m3row = await say(snd, m3)
  check(await until(async () => (await msgByBody(m3))?.delivered_at, 20_000), 'R3 delivered while scrolled up')
  const placeAt = (id, frac) =>
    rec.evaluate(
      ([id, f]) => {
        const l = document.querySelector('.ch-list')
        const e = document.querySelector(`[data-mid="${id}"]`)
        if (!l || !e) return null
        const lr = l.getBoundingClientRect()
        const er = e.getBoundingClientRect()
        l.scrollTop += er.top + f * er.height - lr.bottom
        l.dispatchEvent(new Event('scroll'))
        const er2 = e.getBoundingClientRect()
        const lr2 = l.getBoundingClientRect()
        const shown = Math.max(0, Math.min(er2.bottom, lr2.bottom) - Math.max(er2.top, lr2.top))
        return { h: Math.round(er2.height), listH: Math.round(lr2.height), shown: Math.round(shown), ofMsg: +(shown / er2.height).toFixed(2), ofList: +(shown / lr2.height).toFixed(2) }
      },
      [id, frac],
    )
  await until(() => rec.$(`[data-mid="${m3row.id}"]`), 10_000)
  const g30 = await placeAt(m3row.id, 0.3)
  await rec.waitForTimeout(3000)
  check(!(await msgByBody(m3)).seen_at, 'R3 ~30% on screen: not seen after 3 s', g30)
  await shot(rec, 'r3-recipient-partial.png')
  const g75 = await placeAt(m3row.id, 0.75)
  check(await until(async () => (await msgByBody(m3))?.seen_at, 15_000), 'R3 ~75% on screen: seen', g75)

  // T. A message taller than the list: a sliver shows, not seen; once it fills half the list it is, although it never
  // gets near a quarter of itself
  await rec.$eval('.ch-list', (el) => {
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll'))
  })
  await rec.waitForTimeout(800)
  const tall = `T: a tall one\n${'kopi?\n'.repeat(78)}ok`
  const tallRow = await say(snd, tall)
  await until(() => rec.$(`[data-mid="${tallRow.id}"]`), 10_000)
  const sliver = await rec.evaluate((id) => {
    const l = document.querySelector('.ch-list')
    const e = document.querySelector(`[data-mid="${id}"]`)
    l.scrollTop += e.getBoundingClientRect().top - l.getBoundingClientRect().bottom + 30
    l.dispatchEvent(new Event('scroll'))
    const er = e.getBoundingClientRect()
    const lr = l.getBoundingClientRect()
    return { h: Math.round(er.height), listH: Math.round(lr.height), shown: Math.round(lr.bottom - er.top) }
  }, tallRow.id)
  await rec.waitForTimeout(2500)
  check(sliver.h > 2 * sliver.listH && !(await msgByBody(tall)).seen_at, 'T a message taller than the list, 30 px of it showing: not seen', sliver)
  const half = await rec.evaluate((id) => {
    const l = document.querySelector('.ch-list')
    const e = document.querySelector(`[data-mid="${id}"]`)
    const lr = l.getBoundingClientRect()
    l.scrollTop += e.getBoundingClientRect().top - (lr.bottom - 0.6 * lr.height)
    l.dispatchEvent(new Event('scroll'))
    const er = e.getBoundingClientRect()
    const shown = Math.min(er.bottom, lr.bottom) - Math.max(er.top, lr.top)
    return { h: Math.round(er.height), listH: Math.round(lr.height), ofList: +(shown / lr.height).toFixed(2), ofMsg: +(shown / er.height).toFixed(2) }
  }, tallRow.id)
  check(await until(async () => (await msgByBody(tall))?.seen_at, 15_000), 'T it fills 60% of the list (under a quarter of itself): seen', half)
  await shot(rec, 't-recipient-tall.png')

  // R4. Ana's socket drops: the receipt broadcast is lost, and her tick still reaches Seen after she reconnects
  await toBottom(rec)
  await rec.waitForTimeout(1500)
  await setHidden(rec, true)
  const m4 = 'R4: seen while your socket was down'
  await say(snd, m4)
  check(await until(async () => (await lastTick(snd)) === 'Delivered', 20_000), 'R4 Ana sees Delivered (Ben’s tab hidden)')
  wsDown.add(ana.id)
  for (const s of sockets)
    if (s.u === ana) {
      sockets.delete(s)
      s.ws.close({ code: 4000, reason: 'proof drop' })
    }
  await snd.waitForTimeout(1500)
  await setHidden(rec, false)
  check(await until(async () => (await msgByBody(m4))?.seen_at, 15_000), 'R4 Ben marks it seen')
  await snd.waitForTimeout(3000)
  const tickDown = await lastTick(snd)
  check(tickDown === 'Delivered', 'R4 with Ana’s socket down her tick has not moved (the broadcast was lost)', tickDown)
  wsDown.delete(ana.id)
  const back = Date.now()
  check(await until(async () => (await lastTick(snd)) === 'Seen', 90_000, 250), 'R4 after Ana reconnects her tick catches up to Seen', { seconds: (Date.now() - back) / 1000 })
  await shot(snd, 'r4-sender-seen.png')

  // C. Search, then pause, drawn over the open chat: delivered, not seen, until each closes
  for (const [label, open, close] of [
    ['search', ['setSearch', true], ['setSearch', false]],
    ['pause', ['setPaused', true], ['setPaused', false]],
  ]) {
    await toBottom(rec)
    await rec.waitForTimeout(800)
    await game(rec, ...open)
    const body = `C: sent while ${label} covered your chat`
    const row = await say(snd, body)
    check(await until(async () => (await msgByBody(body))?.delivered_at, 20_000), `C ${label} open: delivered`)
    await rec.waitForTimeout(2500)
    check(!(await msgByBody(body)).seen_at, `C ${label} open over the chat: not seen after 2.5 s`)
    if (label === 'search') await shot(rec, 'c-recipient-search-over-chat.png')
    await game(rec, ...close)
    check(await until(async () => (await msgByBody(body))?.seen_at, 15_000), `C ${label} closed: seen`)
    const acks = await acksFor(rec, row.id)
    check(acks.every((a) => !a.cover?.search && !a.cover?.paused), `C no seen left while ${label} was open`, acks.map((a) => a.cover))
  }

  // W. The district warp over the open chat (the trip's portal step: startTravel leaves the tray open)
  await toBottom(rec)
  await rec.waitForTimeout(800)
  await game(rec, 'startTravel', 'tanjongpagar')
  check(!!(await until(() => rec.$('.warp-overlay'), 10_000)), 'W the warp covers the screen with the chat open')
  const mw = 'W: sent while the warp covered your chat'
  const wRow = await say(snd, mw)
  const deliveredUnder = await until(async () => (await msgByBody(mw))?.delivered_at && { overlay: !!(await rec.$('.warp-overlay')) }, 20_000)
  check(deliveredUnder?.overlay, 'W delivered while the warp is still up', deliveredUnder)
  await shot(rec, 'w-recipient-warp.png')
  const seenUnder = await until(async () => (await msgByBody(mw))?.seen_at || !(await rec.$('.warp-overlay')), 60_000, 100)
  check(!(await msgByBody(mw)).seen_at, 'W not seen while the warp covers the chat', { warpGone: seenUnder === true })
  check(await until(async () => !(await rec.$('.warp-overlay')), 90_000), 'W the warp lifts')
  check((await rec.$('.ch-list')) && (await rec.evaluate(() => window.__chatGame.getState().connectOpen)), 'W the chat is still open after the trip')
  check(await until(async () => (await msgByBody(mw))?.seen_at, 20_000), 'W once the warp lifts, the message on screen is seen')
  const wAcks = await acksFor(rec, wRow.id)
  check(wAcks.length > 0 && wAcks.every((a) => !a.warp && !a.cover?.travel), 'W no seen left while the warp was up', wAcks.map((a) => ({ warp: a.warp, cover: a.cover })))
  await shot(rec, 'w-recipient-after-warp.png')

  // S1. Ana's receipts replayed out of order: Seen, then Delivered, then the message twice
  const topic = `realtime:user:${ana.id}`
  const live = await until(() => [...sockets].find((s) => s.topics.has(topic)), 15_000)
  if (!live) throw new Error('Ana did not rejoin her private topic')
  w.hold(true)
  const outgoing = await t.rpc(ana, 'send_message', conn, 'S1: receipts out of order')
  const sid = outgoing.message.id
  await t.rpc(ben, 'ack_messages', [sid], 'delivered')
  await t.rpc(ben, 'ack_messages', [sid], 'seen')
  const rows = (await t.broadcasts(`user:${ana.id}`)).filter((r) => r.payload?.id === sid || r.payload?.receipts?.some((p) => p.id === sid))
  check(rows.length === 3, 'S1 the database wrote the message and both receipts', rows.map((r) => r.event))
  const [mRow, dRow, sRow] = rows
  const emit = (row) => live.ws.send(JSON.stringify([null, null, topic, 'broadcast', { type: 'broadcast', event: row.event, payload: row.payload }]))
  emit(sRow)
  emit(dRow)
  emit(mRow)
  emit(mRow)
  const bubble = snd.getByText(outgoing.message.body, { exact: true })
  await bubble.first().waitFor({ timeout: 20_000 })
  await snd.waitForTimeout(500)
  check((await bubble.count()) === 1, 'S1 the repeated message shows once')
  check((await lastTick(snd)) === 'Seen', 'S1 a late Delivered keeps the early Seen', { tick: await lastTick(snd) })
  await shot(snd, 's1-sender-out-of-order.png')
  w.hold(false)
  await w.fanOut()

  // S2. An older loaded message of Ana's is seen while she is offline; after she reconnects its tick says Seen and
  // her place in the history is kept
  await snd.$eval('.ch-list', (el) => {
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll'))
  })
  const old = snd.locator('.ch-msg').filter({ hasText: 'S2: an older message of yours' })
  for (let i = 0; i < 6 && !(await old.count()); i++) {
    await snd.waitForTimeout(1500)
    await snd.$eval('.ch-list', (el) => {
      el.scrollTop = 0
      el.dispatchEvent(new Event('scroll'))
    })
  }
  await old.waitFor({ timeout: 20_000 })
  await old.scrollIntoViewIfNeeded({ timeout: 20_000 })
  await snd.waitForTimeout(800)
  const oldTick = old.locator('.ch-tick')
  check((await oldTick.getAttribute('aria-label')) === 'Delivered', 'S2 the older page loads with a Delivered tick')
  const before = await snd.$eval('.ch-list', (el) => el.scrollTop)
  drop(ana)
  await t.rpc(ben, 'ack_messages', [oldOutgoing.id], 'seen')
  // send it now, while Ana has no socket: it reaches nobody, as hosted Realtime would drop it
  const sentBefore = broadcasts.length
  await w.fanOut()
  const lost = broadcasts.slice(sentBefore).filter((b) => b.topic === `user:${ana.id}` && b.event === 'receipt')
  check(lost.length === 1 && lost[0].heard === 0, 'S2 the Seen receipt is broadcast while Ana is offline and reaches no one', lost)
  await snd.waitForTimeout(1500)
  const callsBefore = calls.length
  offline.delete(ana.id)
  check(await until(() => [...sockets].some((s) => s !== live && s.u === ana && s.topics.has(topic)), 45_000), 'S2 Ana reconnects to her private topic')
  const seenOld = await until(async () => (await oldTick.getAttribute('aria-label')) === 'Seen', 30_000, 250)
  const after = await snd.$eval('.ch-list', (el) => el.scrollTop)
  const refresh = calls.slice(callsBefore).filter((c) => c.fn === 'message_receipts')
  check(seenOld && refresh.length > 0, 'S2 after reconnecting, the refresh brings the older message’s Seen tick', {
    refreshCalls: refresh.length,
    ids: refresh.map((c) => c.n),
  })
  const inView = await old.evaluate((el) => {
    const l = el.closest('.ch-list').getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return r.bottom > l.top && r.top < l.bottom
  })
  check(Math.abs(after - before) < 40 && inView, 'S2 and the history stays where she was reading', { before, after, inView })
  await shot(snd, 's2-sender-older-seen.png')

  // every seen acknowledgement Ben's page sent, judged together
  const acks = await rec.evaluate(() => window.__seenAcks)
  const bad = acks.filter((a) => !a.listOnScreen || a.warp || a.vis !== 'visible' || (a.cover && Object.values(a.cover).some(Boolean)))
  check(acks.length > 0 && bad.length === 0, 'no seen acknowledgement left Ben’s page while the list was off screen, covered or hidden', { count: acks.length, bad })
  writeFileSync(join(out, 'seen-acks.json'), JSON.stringify(acks, null, 2))
  check(errors.length === 0, 'no page threw', errors)
} catch (e) {
  check(false, `the proof stopped: ${e.message.split('\n')[0]}`)
  for (const [name, page] of [
    ['snd', snd],
    ['rec', rec],
  ])
    await page?.screenshot({ path: join(out, `fail-${name}.png`) }).catch(() => {})
} finally {
  await browser.close()
  await db.close()
}
const ok = w.finish('proof-seen.json', {
  calls: calls.filter((c) => ['ack_messages', 'chat_inbox', 'message_receipts', 'thread_messages'].includes(c.fn)),
})
console.log(ok ? 'chat-proof-seen: ok' : `chat-proof-seen: FAILED (see ${join(out, 'proof-seen.json')})`)
process.exit(ok ? 0 : 1)
