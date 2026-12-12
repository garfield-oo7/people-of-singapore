// Run against a local production build with node scripts/check-shadow-restore.mjs <base-url>.
// CHROME_PATH can select the Chromium executable used by the other browser checks.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { RedFormat, RGBAFormat } from 'three'

const url = new URL('/?perf&q=high&district=raffles&time=12', process.argv[2])
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname))
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const results = []
  for (const [timing, format] of [['before inspection', RGBAFormat], ['after inspection', RedFormat]]) {
    const page = await browser.newPage({ viewport: { width: 480, height: 320 } })
    await page.route('**/*', route => {
      const request = new URL(route.request().url())
      return request.origin === url.origin ? route.continue() : route.abort()
    })
    await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1'))
    await page.goto(url.href, { waitUntil: 'commit' })
    await page.locator('.intro--ready').waitFor()
    await page.keyboard.press('Enter')
    await page.locator('.intro--gone').waitFor()
    const result = await page.evaluate(async ({ format, redFormat }) => {
      const world = window.__dob
      const renderer = world.gl()
      const gl = renderer.getContext()
      let sun
      world.scene().traverse(o => { if (o.isDirectionalLight && o.castShadow) sun = o })
      if (sun.shadow.map.texture.format !== redFormat) throw new Error('Expected an inspected R8 target')
      function restoreContext() {
        const ext = gl.getExtension('WEBGL_lose_context')
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Context restoration timed out')), 10000)
          renderer.domElement.addEventListener('webglcontextlost', () => setTimeout(() => ext.restoreContext(), 100), { once: true })
          renderer.domElement.addEventListener('webglcontextrestored', () => { clearTimeout(timer); resolve() }, { once: true })
          ext.loseContext()
        })
      }
      if (format !== redFormat) {
        // Start with an empty inspection cache. Draw once, then lose the context before Lighting runs.
        await restoreContext()
        if (sun.shadow.map !== null) throw new Error('Expected a fresh shadow after the preparatory restore')
        renderer.render(world.scene(), world.camera())
      }
      const oldTarget = sun.shadow.map
      if (oldTarget.texture.format !== format) throw new Error('Unexpected shadow format before loss')
      await restoreContext()
      const errors = []
      const until = performance.now() + 10000
      const start = window.__renderStats.frames
      while (window.__renderStats.frames < start + 4) {
        if (performance.now() >= until) throw new Error('No restored game frames')
        await new Promise(requestAnimationFrame)
        const error = gl.getError()
        if (error !== gl.NO_ERROR) errors.push(error)
      }
      return { replaced: sun.shadow.map !== oldTarget, format: sun.shadow.map.texture.format, errors }
    }, { format, redFormat: RedFormat })
    results.push({ timing, ...result })
    await page.close()
  }
  console.log(JSON.stringify(results))
  for (const result of results) {
    assert.deepEqual(result.errors, [], result.timing)
    assert.ok(result.replaced, result.timing)
    assert.equal(result.format, RedFormat)
  }
} finally {
  await browser.close()
}
