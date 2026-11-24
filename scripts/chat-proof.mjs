#!/usr/bin/env node
// Two signed-in members chat in the real app (parity U6): ticks go sent → delivered → seen, typing shows and
// expires, day separators, "↓ NEW MESSAGE", and the cases that must not count as seen (a chat not opened yet, a
// hidden tab, a message scrolled away), plus a dropped live channel that catches up through chat_inbox.
// The database and transport stand-in are in scripts/chat-proof/world.mjs.
//
//   SUPABASE_URL=http://127.0.0.1:3931 SUPABASE_PUBLISHABLE_KEY=proof npm run build && npx next start -p 3930
//   node scripts/chat-proof.mjs http://127.0.0.1:3930 <out-dir> [--chrome PATH]
//
// Desktop (Ana, 1280x800) and phone (Ben, 390x844, touch) run in one browser. Writes PNGs and proof.json to
// <out-dir>; exits non-zero when a step fails or a page throws.

import { join } from 'node:path'
import { args, world } from './chat-proof/world.mjs'

const { base, out, chrome } = args('scripts/chat-proof.mjs')
const w = await world({ base, out, chrome })
const { browser, db, ana, ben, conn, history, calls, broadcasts, offline, errors, touchNotes } = w
const { msgByBody, drop, member, enter, press, openChat, lastTick, send, setHidden, check, until, shot } = w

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
const ok = w.finish('proof.json', { calls: receiptCalls, broadcasts: broadcasts.filter((b) => b.event !== 'connections') })
console.log(ok ? `chat-proof: ok (${w.shots?.length ?? ''} screenshots in ${out})` : `chat-proof: FAILED (see ${join(out, 'proof.json')})`)
process.exit(ok ? 0 : 1)
