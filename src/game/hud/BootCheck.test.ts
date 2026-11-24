import { describe, expect, it } from 'vitest'
import { accelerationAdvice, bootFor, classifyGraphics, type OpenContext } from './BootCheck'

describe('classifyGraphics', () => {
  // a browser whose strict context (failIfMajorPerformanceCaveat) and plain context report these renderers
  const browser = (strict: string | null, plain: string | null) => {
    const asked: WebGLContextAttributes[] = []
    const open: OpenContext = (attrs) => {
      asked.push(attrs)
      return attrs.failIfMajorPerformanceCaveat ? strict : plain
    }
    return { open, asked }
  }

  it('passes a hardware renderer', () => {
    expect(classifyGraphics(browser('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', null).open)).toBe('ok')
  })
  it('passes a renderer the browser hides', () => {
    expect(classifyGraphics(browser('', null).open)).toBe('ok')
  })
  it('names software when the renderer string says so, strict context or not', () => {
    expect(classifyGraphics(browser('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))', null).open)).toBe('software')
    expect(classifyGraphics(browser(null, 'llvmpipe (LLVM 15.0.7, 256 bits)').open)).toBe('software')
  })
  it('calls a refused strict context on a hardware renderer slow, not software', () => {
    expect(classifyGraphics(browser(null, 'Intel(R) Iris(R) Xe Graphics').open)).toBe('slow')
    expect(classifyGraphics(browser(null, '').open)).toBe('slow')
  })
  it('reports no WebGL 2 when neither context opens', () => {
    expect(classifyGraphics(browser(null, null).open)).toBe('none')
  })
  it("asks for the game's own context attributes", () => {
    const b = browser(null, 'Intel(R) Iris(R) Xe Graphics')
    classifyGraphics(b.open)
    expect(b.asked).toHaveLength(2)
    for (const attrs of b.asked) expect(attrs).toMatchObject({ powerPreference: 'high-performance', antialias: false, stencil: false })
  })
  it('never blocks the city when the probe throws', () => {
    expect(
      classifyGraphics(() => {
        throw new Error('context lost')
      }),
    ).toBe('ok')
  })
})

describe('bootFor', () => {
  it('opens the city on a graphics card', () => {
    expect(bootFor('ok', false, false)).toBe('game')
  })
  it('warns on a software or slow renderer until someone enters anyway', () => {
    expect(bootFor('software', false, false)).toBe('software')
    expect(bootFor('software', true, false)).toBe('game')
    expect(bootFor('slow', false, false)).toBe('slow')
    expect(bootFor('slow', true, false)).toBe('game')
  })
  it('never opens the city without WebGL 2, even after ENTER ANYWAY elsewhere', () => {
    expect(bootFor('none', false, false)).toBe('none')
    expect(bootFor('none', true, false)).toBe('none')
  })
  it('?software shows the warning on any machine that can draw, remembered or not', () => {
    expect(bootFor('ok', true, true)).toBe('software')
    expect(bootFor('slow', true, true)).toBe('software')
  })
  it('?software never offers ENTER ANYWAY without WebGL 2', () => {
    expect(bootFor('none', false, true)).toBe('none')
    expect(bootFor('none', true, true)).toBe('none')
  })
})

describe('accelerationAdvice', () => {
  const chrome =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  const edge = `${chrome} Edg/131.0.0.0`
  const firefox = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
  const safari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
  const chromeOnIphone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
  const firefoxOnIphone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15'
  const chromeOnAndroid =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

  it("names each desktop browser's own setting", () => {
    expect(accelerationAdvice(chrome).where).toMatch(/^Chrome: Settings → System/)
    expect(accelerationAdvice(edge).where).toMatch(/^Edge: Settings → System and performance/)
    expect(accelerationAdvice(firefox).where).toMatch(/^Firefox: Settings → General → Performance/)
    expect(accelerationAdvice(chrome).action).toMatch(/hardware acceleration/)
  })
  it('gives Safari and unknown browsers no settings path, and suggests another browser', () => {
    for (const ua of [safari, 'SomeBrowser/1.0']) {
      expect(accelerationAdvice(ua).where).toBeNull()
      expect(accelerationAdvice(ua).action).toMatch(/Chrome, Firefox or Edge/)
      expect(accelerationAdvice(ua).action).not.toMatch(/hardware acceleration/)
    }
  })
  it('gives phones and tablets no desktop settings path', () => {
    for (const ua of [chromeOnIphone, firefoxOnIphone, chromeOnAndroid]) {
      expect(accelerationAdvice(ua).where).toBeNull()
      expect(accelerationAdvice(ua).action).toMatch(/no switch/)
    }
    // iPadOS asks for desktop pages with a Mac user agent; its touch screen gives it away
    expect(accelerationAdvice(safari, 5).where).toBeNull()
  })
})
