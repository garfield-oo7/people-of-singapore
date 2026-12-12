// Run against next start on localhost: [CHROME_PATH=<chromium binary>] node scripts/models/travel-check.mjs <base> <shots> [--recover] [--gpu]
// Set CHROME_PATH when Playwright's bundled browser isn't installed.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, devices } from 'playwright-core'

const [base, shots, ...modes] = process.argv.slice(2)
const recover = modes.includes('--recover')
assert(modes.every(m => m === '--gpu' || m === '--recover'), 'Unknown travel check mode')
assert(base && shots, 'Expected a localhost base URL and a screenshot directory')
const timeout = 120_000
const districts = [
  { id: 'raffles', title: 'RAFFLES PLACE', portal: [-20, 39], residents: 5 },
  { id: 'tanjongpagar', title: 'TANJONG PAGAR', portal: [-45, 33], residents: 4 },
  { id: 'marinabay', title: 'MARINA BAY', portal: [-18, -5], residents: 2 },
  { id: 'eastcoastpark', title: 'EAST COAST PARK', portal: [-345, 59], residents: 0 },
  { id: 'sentosa', title: 'SENTOSA', portal: [-1.5, -19], residents: 0 },
  { id: 'kampongglam', title: 'KAMPONG GELAM', portal: [4, 58], residents: 0 },
  { id: 'joochiat', title: 'JOO CHIAT', portal: [6.4, 56.5], residents: 0 },
  { id: 'tiongbahru', title: 'TIONG BAHRU', portal: [22, 0.5], residents: 0 },
]
const order = [...districts, districts[0]]
const destinationsWithNewModels = {
  tanjongpagar: ['designer.glb', 'creative.glb', 'moonshot.glb', 'rockstar.glb'],
  marinabay: ['founder.glb', 'robot.glb', 'merlion.glb', 'merlion-cub.glb'],
}
const glbs = /\.glb(?:\?|$)/

await mkdir(shots, { recursive: true })
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: modes.includes('--gpu') ? ['--enable-gpu', '--use-angle=gl', '--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const context = await browser.newContext(devices['Pixel 7'])
  const page = await context.newPage()
  page.setDefaultTimeout(timeout)
  await page.addInitScript(() => {
    localStorage.setItem('pos.slowOk', '1')
    // Track only the backing canvases the live minimap actually composites.
    // Hold references so that a GC pass cannot mask a missing bitmap release.
    window.minimapSources = new Set()
    const draw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (this.canvas.classList.contains('mm-canvas') && image instanceof HTMLCanvasElement) {
        window.minimapSources.add(image)
      }
      return draw.call(this, image, ...args)
    }
  })
  const errors = []
  const expectedErrors = new Set()
  page.on('pageerror', (error) => {
    if (!expectedErrors.has(error.message)) errors.push(error.message)
  })
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`${res.status()} ${res.url()}`)
  })

  const failed = new Map()
  let blockOnly
  const blockModel = (route) => {
    const { pathname, search } = new URL(route.request().url())
    if (blockOnly && !pathname.endsWith(blockOnly)) return route.continue()
    // React reports caught scene errors, too. Ignore only the failures we inject.
    expectedErrors.add(`Could not load ${pathname}${search}: Failed to fetch`)
    return route.abort('internetdisconnected')
  }
  page.on('requestfailed', (request) => {
    if (!glbs.test(request.url())) return
    const file = new URL(request.url()).pathname.split('/').at(-1)
    failed.set(file, (failed.get(file) ?? 0) + 1)
  })

  async function waitForDistrict(title) {
    await page.waitForFunction((district) => {
      if (!document.querySelector('canvas') || document.querySelector('.warp-overlay')) return false
      const intro = document.querySelector('.intro')
      if (intro && getComputedStyle(intro).opacity !== '0') return false
      return document.querySelector('.hud-district')?.textContent?.trim() === district
    }, title, { polling: 500 })
  }

  // The debug panel covers the touch portal prompt. Perf alone exposes the counters.
  await page.goto(`${base}/?perf&q=high&time=12:00`, { waitUntil: 'commit' })
  await page.locator('.intro--ready').waitFor()
  await page.keyboard.press('Enter')
  for (const [index, stop] of order.entries()) {
    await waitForDistrict(stop.title)
    const blocked = destinationsWithNewModels[stop.id]
    if (recover && blocked) {
      const deadline = Date.now() + timeout
      while (Date.now() < deadline && blocked.some((file) => (failed.get(file) ?? 0) < 2)) {
        assert.deepEqual(errors, [])
        await page.waitForTimeout(200)
      }
      for (const file of blocked) assert((failed.get(file) ?? 0) >= 2, `Expected a retry for ${file}`)
      const frames = await page.evaluate(() => window.__renderStats.frames)
      await page.waitForFunction((previous) => window.__renderStats.frames > previous + 2, frames)
      await page.screenshot({ path: join(shots, `${index}-${stop.id}-blocked.png`) })
      console.log(stop.id, 'rendered during model failures', Object.fromEntries(failed))
      if (stop.id === 'marinabay') {
        blockOnly = '/merlion-cub.glb'
        await page.waitForFunction(() => {
          const scene = window.__dob?.scene()
          return scene?.getObjectByName('Merlion statue')?.visible && !scene.getObjectByName('Merlion cub')
        }, null, { polling: 500 })
        console.log('marinabay statue recovered while cub remained blocked')
      }
      await page.unroute(glbs, blockModel)
    }
    const arrival = await page.waitForFunction(({ id, residents }) => {
      const scene = window.__dob?.scene()
      if (!scene) return

      let rigs = 0
      scene.traverse((object) => {
        if (object.name === 'CharacterArmature' || object.name === 'RobotArmature') rigs++
      })
      const statue = scene.getObjectByName('Merlion statue')
      const cub = scene.getObjectByName('Merlion cub')
      if (rigs < residents + 1) return
      if (id === 'marinabay' && (!statue?.geometry.index?.count || !cub?.geometry.index?.count)) return
      return { rigs, statueTriangles: (statue?.geometry.index?.count ?? 0) / 3, cubTriangles: (cub?.geometry.index?.count ?? 0) / 3 }
    }, stop, { polling: 500, timeout })
    const result = await arrival.jsonValue()
    if (stop.id === 'marinabay') {
      assert.equal(result.statueTriangles, 34528)
      assert.equal(result.cubTriangles, 7282)
    }
    await page.waitForFunction(count => window.minimapSources.size >= count, index + 1)
    const pixels = await page.evaluate(() => [...window.minimapSources]
      .map(c => c.width * c.height).filter(Boolean))
    assert.equal(pixels.length, 1, `${stop.id} retained earlier minimaps`)
    assert(pixels[0] <= 6_000_000)
    console.log(stop.id, result, 'minimap pixels', pixels[0])
    await page.screenshot({ path: join(shots, `${index}-${stop.id}.png`) })

    const next = order[index + 1]
    if (!next) break
    if (recover && destinationsWithNewModels[next.id]) {
      failed.clear()
      await page.route(glbs, blockModel)
    }
    await page.evaluate(([x, z]) => window.__dob.teleport(x + 1.5, z, 0), stop.portal)
    await page.locator('.prompt--portal').click()
    await page.locator('.warp-tile', { hasText: next.title }).click()
    await page.locator('.warp-overlay--card').waitFor()
  }
  // The guided route suspends the city while the old nameplates are still mounted.
  // Exercise it separately from using the portal picker directly.
  await page.locator('.touch-map').tap()
  await page.locator('.map-district', { hasText: 'SENTOSA' }).tap()
  await waitForDistrict('SENTOSA')
  await page.locator('.np-layer .np').waitFor({ state: 'detached' })
  await page.locator('.touch-map').tap()
  await page.locator('.map-place[title="Palawan Viewing Towers"]').waitFor()
  await page.locator('.map-close').tap()
  await page.screenshot({ path: join(shots, 'sentosa-guided.png') })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
