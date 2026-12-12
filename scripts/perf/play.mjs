// CHROME_PATH=/path/to/chrome node scripts/perf/play.mjs 'http://127.0.0.1:3000/?district=raffles&time=15:00' 5k
import { chromium, devices } from 'playwright-core'
import assert from 'node:assert/strict'

const [, , url, mode = '5k'] = process.argv
const walkMs = Number(process.env.WALK_SECONDS ?? 12) * 1000
assert(Number.isFinite(walkMs) && walkMs > 5000, 'WALK_SECONDS must exceed five seconds')
const base = new URL(url)
assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))
base.searchParams.set('perf', '')
const profiles = {
  '5k': { viewport: { width: 5120, height: 2880 } },
  retina: { viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 2 },
  laptop: { viewport: { width: 1920, height: 1080 } },
  phone: devices['Pixel 7'],
  'slow-phone': devices['Pixel 7'],
}
assert(Object.hasOwn(profiles, mode))
const phone = mode === 'phone' || mode === 'slow-phone'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || chromium.executablePath(),
  args: ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage(profiles[mode])
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', req => errors.push([req.url(), req.failure().errorText]))
  page.on('response', res => { if (res.status() >= 400) errors.push([res.url(), res.status()]) })
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort())
  const cdp = await page.context().newCDPSession(page)
  if (phone) {
    await cdp.send('Network.enable')
    const slow = mode === 'slow-phone'
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: slow ? 400 : 150, downloadThroughput: slow ? 50000 : 200000,
      uploadThroughput: slow ? 25000 : 93750, connectionType: slow ? 'cellular3g' : 'cellular4g',
    })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(2000)
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.intro--ready')) return
      window.readyAt = performance.now()
      observer.disconnect()
    })
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  })
  await page.goto(base.href, { waitUntil: 'commit' })
  await page.waitForSelector('.intro--ready, .boot-still', { timeout: 120000 })
  assert.equal(await page.locator('.boot-still').count(), 0, 'Hardware acceleration required')
  if (phone) {
    await page.locator('.intro-cta button').first().tap()
    await page.waitForSelector('.touch-layer')
    const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: 90, y }] })
    await touch('touchStart', 560)
    await page.waitForSelector('.joy')
    await touch('touchMove', 504)
  } else {
    await page.keyboard.press('Enter')
    await page.waitForSelector('.hud-district')
    await page.keyboard.down('w')
  }
  const result = await page.evaluate(async (walkMs) => {
    const stats = window.__renderStats
    const start = await new Promise(requestAnimationFrame)
    const pos = window.__dob.pos()
    const samples = []
    let drawn = stats.frames
    const canvas = window.__dob.gl().domElement
    while (performance.now() - start < walkMs) {
      const now = await new Promise(requestAnimationFrame)
      if (stats.frames === drawn) continue
      drawn = stats.frames
      samples.push([now - start, canvas.width, canvas.height])
    }
    const steady = samples.filter(([ms]) => ms >= walkMs - 5000)
    const times = steady.slice(1).map(([ms], i) => ms - steady[i][0]).sort((a, b) => a - b)
    const gaps = samples.map(([ms], i) => ms - (i ? samples[i - 1][0] : 0)).sort((a, b) => a - b)
    const delta = window.__dob.pos().map((v, i) => v - pos[i])
    const resources = performance.getEntriesByType('resource').filter(r => r.responseEnd <= window.readyAt)
    return {
      signsAtReady: resources.filter(r => r.name.includes('/fonts/signs/')).length,
      gpu: stats.gpu, district: document.querySelector('.hud-district').textContent.trim(),
      readyMs: Math.round(window.readyAt), bytesAtReady: resources.reduce((sum,r) => sum + r.encodedBodySize, 0),
      moved: Math.hypot(...delta), delta,
      calls: stats.calls, tris: stats.tris,
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
      sizes: samples.filter((s,i) => !i || samples[i-1][1] !== s[1]).map(([ms,w,h]) => [Math.round(ms),w,h]),
      fullFps: 1000 * samples.length / samples.at(-1)[0], worstMs: gaps.at(-1),
      fullP95ms: gaps[Math.floor(gaps.length * 0.95)], fullOver25ms: gaps.filter(t => t > 25).length,
      frames: steady.length, fps: 1000 * times.length / (steady.at(-1)[0] - steady[0][0]),
      p95ms: times[Math.floor(times.length * 0.95)], over25ms: times.filter(t => t > 25).length,
    }
  }, walkMs)
  console.log(JSON.stringify({url, mode, walkMs, ...result, errors}))
  assert(errors.length === 0 && result.moved > 0 && result.tris > 0 && result.frames > 1)
} finally {
  await browser.close()
}
