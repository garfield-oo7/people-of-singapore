// Run against next start on localhost: node scripts/models/travel-check.mjs <base> <shots>
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, devices } from 'playwright-core'

const [base, shots] = process.argv.slice(2)
assert(base && shots, 'Expected a localhost base URL and a screenshot directory')
const timeout = 120_000
const districts = [
  { id: 'raffles', title: 'RAFFLES PLACE', portal: [-20, 39], residents: 5 },
  { id: 'tanjongpagar', title: 'TANJONG PAGAR', portal: [-45, 33], residents: 4 },
  { id: 'marinabay', title: 'MARINA BAY', portal: [-18, -5], residents: 2 },
]
const order = [...districts, districts[0]]

await mkdir(shots, { recursive: true })
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const context = await browser.newContext(devices['Pixel 7'])
  const page = await context.newPage()
  page.setDefaultTimeout(timeout)
  await page.addInitScript(() => localStorage.setItem('pos.slowOk', '1'))
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`${res.status()} ${res.url()}`)
  })

  await page.goto(`${base}/?perf&debug&q=high&time=12:00`, { waitUntil: 'commit' })
  await page.locator('.intro--ready').waitFor()
  await page.keyboard.press('Enter')
  for (const [index, stop] of order.entries()) {
    const arrival = await page.waitForFunction(({ title, id, residents }) => {
      if (document.querySelector('.hud-district')?.textContent?.trim() !== title) return
      const intro = document.querySelector('.intro')
      if ((intro && getComputedStyle(intro).opacity !== '0') || document.querySelector('.warp-overlay')) return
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
    console.log(stop.id, result)
    await page.screenshot({ path: join(shots, `${index}-${stop.id}.png`) })

    const next = order[index + 1]
    if (!next) break
    await page.evaluate(([x, z]) => window.__dob.teleport(x + 1.5, z, 0), stop.portal)
    await page.locator('.prompt--portal').click()
    await page.locator('.warp-row', { hasText: next.title }).click()
    await page.locator('.warp-overlay--card').waitFor()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
