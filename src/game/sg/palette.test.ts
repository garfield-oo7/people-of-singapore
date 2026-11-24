import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Every colour in the Singapore kit and districts is a named token: the shared palette (src/lib/palette.ts) or
// one of the two local tables (sg/palette.ts, sg/raffles/palette.ts). This reads the sources, so an inline hex
// colour anywhere else under src/game/sg fails here.

const ROOT = 'src/game/sg'
const TABLES = [join(ROOT, 'palette.ts'), join(ROOT, 'raffles', 'palette.ts'), join(ROOT, 'marinabay', 'palette.ts')]

const files = (p: string): string[] =>
  p.endsWith('.ts') || p.endsWith('.tsx') ? [p] : readdirSync(p, { withFileTypes: true }).flatMap((e) => e.isDirectory() || /\.tsx?$/.test(e.name) ? files(join(p, e.name)) : [])

/** Code without its comments (a `//` after `:` is a URL, not a comment). */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')

const HEX = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g

describe('sg palette', () => {
  const sources = files(ROOT).filter((f) => !f.endsWith('.test.ts') && !f.endsWith('osm.generated.ts') && !TABLES.includes(f))

  it('reads the district sources', () => {
    expect(sources.length).toBeGreaterThan(10)
    expect(sources.some((f) => f.endsWith('kit.tsx'))).toBe(true)
    expect(sources.some((f) => f.endsWith('Pavilion.tsx'))).toBe(true)
  })

  it('has no inline hex colour outside the palette tables', () => {
    const inline = sources.flatMap((f) => (code(readFileSync(f, 'utf8')).match(HEX) ?? []).map((hex) => `${f}: ${hex}`))
    expect(inline, `inline colours (move them to a palette table):\n${inline.join('\n')}`).toEqual([])
  })
})
