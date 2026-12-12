// Two local game windows. Uses Chromium's generated tone, never a real microphone.
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const [, , base, out] = process.argv
assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname))
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || chromium.executablePath(),
  args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
const errors = []
const context = await browser.newContext(process.env.PHONE ? devices['Pixel 7'] : { viewport: { width: 1360, height: 820 } })
await context.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort())
await context.addInitScript(() => {
  localStorage.setItem('pos.slowOk', '1')
  window.tracks = []
  window.played = 0
  const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  navigator.mediaDevices.getUserMedia = async (...args) => {
    const stream = await capture(...args)
    window.tracks.push(...stream.getAudioTracks())
    return stream
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer?.sampleRate === 12000 && this.buffer.getChannelData(0).some(x => Math.abs(x) > 0.005)) window.played++
    return start.call(this, ...args)
  }
})
const button = (page, name) => page.getByRole('button', { name, exact: true })
const snap = (page, name) => page.screenshot({ path: out + '/' + name + '.png' })
async function enter(page) {
  page.setDefaultTimeout(12000)
  page.on('pageerror', error => errors.push(String(error)))
  await page.goto(base + '/?district=kampongglam&perf&time=15:00')
  await page.waitForSelector('.intro--ready', { timeout: 45000 })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.hud-district')
  await page.waitForTimeout(1450)
}
try {
  const a = await context.newPage()
  const b = await context.newPage()
  await enter(a)
  await enter(b)
  await snap(b, 'hud')
  await a.keyboard.press('v')
  await a.locator('[aria-label="THE MAKER"]').click()
  await a.getByText('CUSTOM COLOURS').click()
  await a.locator('[aria-label="top · teal"]').click()
  await a.waitForTimeout(600)
  await snap(a, 'creator')
  await a.locator('.cr-next').click()
  await a.locator('.cr-field input').fill('Asha')
  await a.locator('.cr-answer').fill('Make room for everyone')
  await a.waitForTimeout(400)
  await snap(a, 'identity')
  await a.locator('.cr-next').click()
  await a.locator('.np-name').filter({ hasText: /asha/i }).first().waitFor()
  await enter(a)
  await a.locator('.np-name').filter({ hasText: /asha/i }).first().waitFor()
  assert.equal(await a.evaluate(() => JSON.parse(localStorage.getItem('pos.guest.v1')).look.top), 'teal')
  console.log('Custom appearance, identity, save and restore passed')
  for (const p of [a, b]) {
    if (process.env.PHONE) await button(p, 'Join nearby chat').tap()
    else await p.keyboard.press('y')
    await p.locator('.near-panel').waitFor()
  }
  await button(b, 'Asha · Mute').waitFor()
  const text = a.locator('.near-panel input')
  assert.equal(await text.inputValue(), '')
  await text.fill('Testing WASD, T and M')
  await text.press('Enter')
  await b.locator('.near-log').getByText('Testing WASD, T and M').waitFor()
  await snap(b, 'chat')
  for (const p of [b, a]) {
    await button(p, 'Listen').click()
    await button(p, 'Stop audio').waitFor()
    assert.equal(await p.evaluate(() => window.tracks.length), 0)
  }
  await button(a, 'Start mic').click()
  await button(a, 'Mic on · mute').waitFor()
  await b.waitForFunction(() => window.played > 3)
  await snap(a, 'mic')
  console.log('Text delivery, listen-only, capture, transmission and non-silent playback passed')
  await button(b, 'Asha · Mute').click()
  assert.equal(await b.locator('.near-log').getByText('Testing WASD, T and M').count(), 0)
  const muted = await b.evaluate(() => window.played)
  await b.waitForTimeout(700)
  assert.equal(await b.evaluate(() => window.played), muted)
  await button(b, 'Asha · Unmute').click()
  await b.waitForFunction(n => window.played > n, muted)
  await b.evaluate(() => window.__dob.teleport(0, 84, 0))
  await a.locator('.near-peers button').waitFor({ state: 'detached' })
  await b.waitForTimeout(300)
  const far = await b.evaluate(() => window.played)
  await b.waitForTimeout(700)
  assert.equal(await b.evaluate(() => window.played), far)
  await b.evaluate(() => window.__dob.teleport(0, 44, 0))
  await b.waitForFunction(n => window.played > n, far)
  await button(a, 'Minimise nearby chat').click()
  await button(a, 'Mic on · mute').waitFor()
  await a.keyboard.press('t')
  await a.waitForFunction(() => window.tracks.length === 1 && window.tracks[0].readyState === 'ended')
  await a.waitForSelector('.warp-grid')
  await a.waitForTimeout(550)
  assert.equal(await a.locator('.warp-tile').count(), 8)
  await a.waitForFunction(() => [...document.querySelectorAll('.warp-photo img')].every(img => img.complete && img.naturalWidth > 0))
  if (!process.env.PHONE) {
    await a.keyboard.press('ArrowDown')
    await a.locator('.warp-tile--sel').filter({ hasText: 'JOO CHIAT' }).waitFor()
  }
  await snap(a, 'travel')
  await a.locator('.warp-tile').filter({ hasText: 'JOO CHIAT' }).click()
  await a.locator('.hud-district').filter({ hasText: 'JOO CHIAT' }).waitFor()
  await b.locator('.near-peers button').waitFor({ state: 'detached' })
  console.log('Mute, distance cutoff, return to range, live mic indicator and shutdown for travel passed')
  await a.locator('.warp-overlay').waitFor({ state: 'detached' })
  await a.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError') }
  })
  await a.keyboard.press('y')
  await button(a, 'Listen').click()
  await button(a, 'Start mic').click()
  await a.getByText(/Microphone unavailable/).waitFor()
  await button(a, 'Leave').click()
  await a.locator('.near-panel').waitFor({ state: 'detached' })
  console.log('Missing microphone permission handled, panel left cleanly')
  assert.deepEqual(errors, [])
} catch (error) {
  for (const [i, page] of context.pages().entries()) {
    console.log((await page.locator('body').innerText()).slice(-380))
    await snap(page, 'error' + i)
  }
  console.log(errors)
  throw error
} finally {
  await browser.close()
}
