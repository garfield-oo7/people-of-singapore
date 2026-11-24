'use client'

// Before the 3D city loads: can this browser draw it at a usable speed? Runs in the page's first chunk,
// so it stays free of three.js. A software or slow renderer gets a warning and ENTER ANYWAY, remembered on
// this device. No WebGL 2 gets RELOAD only.

/**
 * What the probe found. three.js needs WebGL 2.
 * software: the renderer string names a software rasteriser (no graphics card).
 * slow: the browser reports a major performance caveat, but the renderer isn't known to be software.
 */
export type Graphics = 'ok' | 'software' | 'slow' | 'none'
/** What the page shows: the game, or the fallback card for that kind. */
export type Boot = 'game' | Exclude<Graphics, 'ok'>

/** localStorage: '1' once someone chose ENTER ANYWAY on a slow renderer. Scripts seed it to skip the card. */
export const SLOW_OK_KEY = 'pos.slowOk'

/** The game's WebGL context attributes (Game.tsx passes these to <Canvas gl>), so the probe asks for the same. */
export const GAME_GL = { antialias: false, powerPreference: 'high-performance', stencil: false } as const

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render driver/i

/** Opens a WebGL 2 context with these attributes and returns its renderer string ('' if hidden), or null. */
export type OpenContext = (attrs: WebGLContextAttributes) => string | null

export function classifyGraphics(open: OpenContext): Graphics {
  try {
    const strict = open({ ...GAME_GL, failIfMajorPerformanceCaveat: true })
    if (strict !== null) return SOFTWARE_RENDERER.test(strict) ? 'software' : 'ok'
    const plain = open(GAME_GL)
    if (plain === null) return 'none'
    return SOFTWARE_RENDERER.test(plain) ? 'software' : 'slow'
  } catch {
    // a probe that can't decide never blocks the city
    return 'ok'
  }
}

const openWebGL2: OpenContext = (attrs) => {
  const gl = document.createElement('canvas').getContext('webgl2', attrs)
  if (!gl) return null
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '')
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return renderer
}

export const probeGraphics = () => classifyGraphics(openWebGL2)

/**
 * ?software shows the warning on any machine that can draw (and ignores a remembered ENTER ANYWAY), to see the
 * card. No WebGL 2 always wins: ENTER ANYWAY there would mount a game that can't start.
 */
export function bootFor(graphics: Graphics, rememberedOk: boolean, forced: boolean): Boot {
  if (graphics === 'none') return 'none'
  if (forced) return 'software'
  if (graphics === 'ok' || rememberedOk) return 'game'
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

/**
 * What to do about software rendering in this browser: the action, and the path to its switch where it has one
 * (desktop Chrome, Edge and Firefox). Safari and phones have no such switch. iPadOS reports a Mac user agent, so a
 * Mac with a touch screen counts as a tablet.
 */
export function accelerationAdvice(userAgent: string, maxTouchPoints = 0): { action: string; where: string | null } {
  if (/iPhone|iPad|iPod|Android/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return { action: 'Phones and tablets have no switch for this. Close other apps and reload, or try another device.', where: null }
  }
  const action = 'Turn on hardware acceleration in your browser’s settings, then restart the browser.'
  if (/Edg\//.test(userAgent)) return { action, where: 'Edge: Settings → System and performance → Use graphics acceleration when available' }
  if (/Firefox\//.test(userAgent))
    return {
      action,
      where: 'Firefox: Settings → General → Performance → untick “Use recommended performance settings”, then tick “Use hardware acceleration when available”',
    }
  if (/Chrome\/|Chromium/.test(userAgent)) return { action, where: 'Chrome: Settings → System → Use graphics acceleration when available' }
  return { action: 'Try the latest Chrome, Firefox or Edge, or another device.', where: null }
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
          {kind === 'none' ? (
            <>
              <h2 className="still-k">THIS BROWSER CAN’T DRAW 3D</h2>
              <p>
                The city is a 3D world and needs WebGL 2, which this browser doesn’t have or has switched off. Try
                the latest Chrome, Safari, Firefox or Edge.
              </p>
            </>
          ) : (
            <SlowAdvice kind={kind} />
          )}
          <div className="still-actions">
            {kind !== 'none' && (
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

function SlowAdvice({ kind }: { kind: 'software' | 'slow' }) {
  if (kind === 'slow') {
    // the browser only says 3D may be slow here, not why, so the card names no cause and no setting
    return (
      <>
        <h2 className="still-k">THE CITY MAY RUN SLOWLY HERE</h2>
        <p>This browser warned that 3D graphics may be slow on this device. You can enter anyway, or try another browser or device.</p>
      </>
    )
  }
  const { action, where } = accelerationAdvice(navigator.userAgent, navigator.maxTouchPoints)
  return (
    <>
      <h2 className="still-k">GRAPHICS ACCELERATION IS OFF</h2>
      <p>This browser is drawing without your graphics card, so the city would crawl. {action}</p>
      {where && <p className="still-hint">{where}</p>}
    </>
  )
}
