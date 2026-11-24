'use client'

// Before the 3D city loads: can this browser draw it at a usable speed? Runs in the page's first chunk,
// so it stays free of three.js. A software renderer (no graphics card) gets a warning with the steps to
// turn acceleration on and ENTER ANYWAY, remembered on this device. No WebGL 2 gets RELOAD only.

/** What the probe found. three.js needs WebGL 2. */
export type Graphics = 'ok' | 'software' | 'none'
/** What the page shows: the game, or the fallback card for that kind. */
export type Boot = 'game' | Exclude<Graphics, 'ok'>

/** localStorage: '1' once someone chose ENTER ANYWAY on a software renderer. Scripts seed it to skip the card. */
export const SLOW_OK_KEY = 'pos.slowOk'

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render driver/i

export function probeGraphics(): Graphics {
  const context = (opts?: WebGLContextAttributes) => document.createElement('canvas').getContext('webgl2', opts)
  const release = (gl: WebGL2RenderingContext) => gl.getExtension('WEBGL_lose_context')?.loseContext()
  try {
    const fast = context({ failIfMajorPerformanceCaveat: true })
    if (fast) {
      const info = fast.getExtension('WEBGL_debug_renderer_info')
      const renderer = info ? String(fast.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
      release(fast)
      return SOFTWARE_RENDERER.test(renderer) ? 'software' : 'ok'
    }
    const slow = context()
    if (!slow) return 'none'
    release(slow)
    return 'software'
  } catch {
    // a probe that can't decide never blocks the city
    return 'ok'
  }
}

/**
 * ?software shows the warning on any machine that can draw (and ignores a remembered ENTER ANYWAY), to see the
 * card. No WebGL 2 always wins: ENTER ANYWAY there would mount a game that can't start.
 */
export function bootFor(graphics: Graphics, rememberedOk: boolean, forced: boolean): Boot {
  if (graphics === 'none') return 'none'
  if (forced) return 'software'
  if (graphics === 'ok' || (graphics === 'software' && rememberedOk)) return 'game'
  return graphics
}

export function decideBoot(): Boot {
  let remembered = false
  try {
    remembered = localStorage.getItem(SLOW_OK_KEY) === '1'
  } catch {}
  return bootFor(probeGraphics(), remembered, new URLSearchParams(location.search).has('software'))
}

export function rememberSlowOk() {
  try {
    localStorage.setItem(SLOW_OK_KEY, '1')
  } catch {}
}

/** Where this browser keeps its hardware-acceleration switch. */
export function accelerationSteps(userAgent: string): string {
  if (/Edg\//.test(userAgent)) return 'Edge: Settings → System and performance → Use graphics acceleration when available'
  if (/Firefox\/|FxiOS/.test(userAgent))
    return 'Firefox: Settings → General → Performance → untick “Use recommended performance settings”, then tick “Use hardware acceleration when available”'
  if (/Chrome\/|CriOS|Chromium/.test(userAgent)) return 'Chrome: Settings → System → Use graphics acceleration when available'
  return 'Look for “hardware acceleration” or “graphics acceleration” in your browser’s settings.'
}

export function LegalLinks() {
  return (
    <nav className="legal-links slant" aria-label="Legal">
      <a className="unslant" href="/terms" target="_blank" rel="noopener">
        TERMS
      </a>
      <a className="unslant" href="/privacy" target="_blank" rel="noopener">
        PRIVACY
      </a>
    </nav>
  )
}

/** The title over a still of Raffles Place, with what's wrong and what to do. */
export function GraphicsFallback({ kind, onEnter }: { kind: Exclude<Graphics, 'ok'>; onEnter: () => void }) {
  return (
    <main className="boot boot-still">
      <div className="intro-shade" />
      <div className="intro-tag slant">
        <span className="unslant">EARLY ACCESS</span>
      </div>
      <LegalLinks />
      <div className="still-body">
        <div className="intro-title still-title">
          <div className="intro-kicker">PEOPLE OF</div>
          <h1>SINGAPORE</h1>
          <p>Walk the city. Meet the people who design it.</p>
        </div>
        <section className="still-card" role="status">
          {kind === 'software' ? (
            <>
              <h2 className="still-k">GRAPHICS ACCELERATION IS OFF</h2>
              <p>
                This browser is drawing without your graphics card, so the city would crawl. Turn on hardware
                acceleration in your browser’s settings, then restart the browser.
              </p>
              <p className="still-hint">{accelerationSteps(navigator.userAgent)}</p>
            </>
          ) : (
            <>
              <h2 className="still-k">THIS BROWSER CAN’T DRAW 3D</h2>
              <p>
                The city is a 3D world and needs WebGL 2, which this browser doesn’t have or has switched off. Try
                the latest Chrome, Safari, Firefox or Edge.
              </p>
            </>
          )}
          <div className="still-actions">
            {kind === 'software' && (
              <button className="btn-primary slant" onClick={onEnter} autoFocus>
                <span className="unslant">ENTER ANYWAY ▸</span>
              </button>
            )}
            <button className="intro-later" onClick={() => location.reload()}>
              RELOAD
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
