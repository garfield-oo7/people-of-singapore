import { describe, expect, it } from 'vitest'
import { accelerationSteps, bootFor } from './BootCheck'

describe('bootFor', () => {
  it('opens the city on a graphics card', () => {
    expect(bootFor('ok', false, false)).toBe('game')
  })
  it('warns on a software renderer until someone enters anyway', () => {
    expect(bootFor('software', false, false)).toBe('software')
    expect(bootFor('software', true, false)).toBe('game')
  })
  it('never opens the city without WebGL 2, even after ENTER ANYWAY elsewhere', () => {
    expect(bootFor('none', false, false)).toBe('none')
    expect(bootFor('none', true, false)).toBe('none')
  })
  it('?software shows the warning on any machine that can draw, remembered or not', () => {
    expect(bootFor('ok', true, true)).toBe('software')
    expect(bootFor('software', true, true)).toBe('software')
  })
  it('?software never offers ENTER ANYWAY without WebGL 2', () => {
    expect(bootFor('none', false, true)).toBe('none')
    expect(bootFor('none', true, true)).toBe('none')
  })
})

describe('accelerationSteps', () => {
  const chrome =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  const edge = `${chrome} Edg/131.0.0.0`
  const firefox = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
  const safari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'

  it("names each browser's own setting", () => {
    expect(accelerationSteps(chrome)).toMatch(/^Chrome: Settings → System/)
    expect(accelerationSteps(edge)).toMatch(/^Edge: Settings → System and performance/)
    expect(accelerationSteps(firefox)).toMatch(/^Firefox: Settings → General → Performance/)
  })
  it('falls back to a general hint where there is no single switch', () => {
    expect(accelerationSteps(safari)).toMatch(/hardware acceleration/)
    expect(accelerationSteps(safari)).not.toMatch(/^(Chrome|Edge|Firefox):/)
  })
})
