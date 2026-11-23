import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SIGN_GLYPHS } from './glyphs'

// Canvas text falls back to whatever the system has if its font slice has not arrived, so every glyph a sign
// paints must be in the warm-up (glyphs.ts). This reads the sign sources themselves (the shop and stall lists,
// street names, the mural, the Raffles boards, the portal sign and the district names), not a copy of them.

const SOURCES = ['src/game/sg', 'src/game/world/Portal.tsx', 'src/game/districts/registry.ts']

const files = (p: string): string[] =>
  p.endsWith('.ts') || p.endsWith('.tsx') ? [p] : readdirSync(p, { withFileTypes: true }).flatMap((e) => files(join(p, e.name)))

/** Code without its comments (a `//` after `:` is a URL, not a comment). */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')

/** Latin-1 and general punctuation: the Latin faces (Barlow) carry these. */
const latin = (c: number) => c <= 0xff || (c >= 0x2000 && c <= 0x206f)

function script(c: number): keyof typeof SIGN_GLYPHS | null {
  if ((c >= 0xac00 && c <= 0xd7af) || (c >= 0x1100 && c <= 0x11ff) || (c >= 0x3130 && c <= 0x318f)) return 'ko'
  if (c >= 0x0b80 && c <= 0x0bff) return 'ta'
  if ((c >= 0x2e80 && c <= 0x9fff) || (c >= 0x3000 && c <= 0x303f) || (c >= 0xff00 && c <= 0xffef) || (c >= 0x2190 && c <= 0x21ff)) return 'zh'
  return null
}

describe('sign glyphs', () => {
  // places.generated.ts holds the map's real place names, which no 3D sign paints
  const sources = SOURCES.flatMap(files).filter((f) => !f.includes('.test.') && !f.endsWith('places.generated.ts'))

  it('reads the sign sources', () => {
    expect(sources.length).toBeGreaterThan(10)
    expect(sources.some((f) => f.endsWith('Mural.tsx'))).toBe(true)
  })

  it('warms up every character a sign paints, in the font that has it', () => {
    const missing: string[] = []
    for (const f of sources)
      for (const ch of code(readFileSync(f, 'utf8'))) {
        const c = ch.codePointAt(0)!
        if (latin(c)) continue
        const s = script(c)
        if (!s) missing.push(`${ch} (U+${c.toString(16).toUpperCase()}) in ${f}: no sign font covers it`)
        else if (!SIGN_GLYPHS[s].includes(ch)) missing.push(`${ch} in ${f}: add it to SIGN_GLYPHS.${s}`)
      }
    expect([...new Set(missing)]).toEqual([])
  })
})
