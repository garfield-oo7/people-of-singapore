import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openSync } from 'fontkit'
import postcss, { type AtRule } from 'postcss'
import { describe, expect, it } from 'vitest'
import { cssCodePoints, missingSourceCharacters } from '../../scripts/fonts/sign-coverage'
import { SIGN_GLYPHS } from './glyphs'

const sources = ['src/game/sg', 'src/game/world/Portal.tsx', 'src/game/districts/registry.ts']
const files = (p: string): string[] => /\.tsx?$/.test(p) ? [p] : readdirSync(p).flatMap(name => files(join(p, name)))
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')

function signUnicodeRange(face: AtRule) {
  const ranges: string[] = []
  face.walkDecls(declaration => {
    if (declaration.prop.includes('\\')) throw new Error('Escaped sign-font descriptor: ' + declaration.prop)
    if (declaration.prop.toLowerCase() === 'unicode-range') ranges.push(declaration.value)
  })
  if (ranges.length !== 1) throw new Error('Expected exactly one unicode-range per sign face, found ' + ranges.length)
  return ranges[0]
}

describe('canvas sign faces', () => {
  it('ships the advertised code points in each font file at both SC weights and KR/Tamil 700', () => {
    const css = readFileSync('src/app/sign-fonts.css', 'utf8')
    const advertised = new Map<string, Set<number>>()
    postcss.parse(css).walkAtRules(/^font-face$/i, rule => {
      const fields = new Map<string, string>()
      rule.walkDecls(decl => { fields.set(decl.prop.toLowerCase(), decl.value) })
      const name = fields.get('font-family')!.match(/^'SG Sign (\w+)'$/)![1]
      const weight = fields.get('font-weight')!
      const path = fields.get('src')!.match(/url\('\/(.+?)'\)/)![1]
      const file = join('public', path)
      const digest = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12)
      expect(path).toMatch(new RegExp('-' + digest + '\\.woff2$'))
      const font = openSync(file)
      if (!('hasGlyphForCodePoint' in font)) throw new Error('Expected a single face in ' + path)
      const key = name + weight
      const points = advertised.get(key) ?? new Set<number>()
      for (const cp of cssCodePoints(signUnicodeRange(rule))) {
        expect(font.hasGlyphForCodePoint(cp), path + ' U+' + cp.toString(16).toUpperCase()).toBe(true)
        points.add(cp)
      }
      advertised.set(key, points)
    })
    for (const [face, chars] of Object.entries({
      SC600: SIGN_GLYPHS.zh + ascii, SC700: SIGN_GLYPHS.zh + ascii,
      KR700: SIGN_GLYPHS.ko, Tamil700: SIGN_GLYPHS.ta + '◌',
    })) expect([...chars].filter(ch => !advertised.get(face)?.has(ch.codePointAt(0)!)), face).toEqual([])
  })

  it('rejects a duplicate unicode-range even when the first descriptor is covered', () => {
    const css = '@font-face { unicode-range: U+7CBF; /* later descriptor */ UNICODE-RANGE: U+7CC0; }'
    expect(() => postcss.parse(css).walkAtRules('font-face', face => { signUnicodeRange(face) }))
      .toThrow('Expected exactly one unicode-range per sign face, found 2')
  })

  it.each(['unicode-r\\61nge', 'unicode-r\\61 nge', '\\75nicode-range'])(
    'rejects a duplicate sign-font descriptor spelled %s', descriptor => {
      const css = '@font-face { unicode-range: U+7CBF; ' + descriptor + ': U+7CC0; }'
      expect(() => postcss.parse(css).walkAtRules('font-face', face => { signUnicodeRange(face) }))
        .toThrow('Escaped sign-font descriptor')
    },
  )

  it('checks both endpoints and the interior of a CSS interval', () => {
    expect([...cssCodePoints('U+7CBF-7CC1, U+0041')]).toEqual([0x7cbf, 0x7cc0, 0x7cc1, 65])
    for (const invalid of ['U+7CBF-', 'U+7CC1-7CBF', 'U+110000']) {
      expect(() => [...cssCodePoints(invalid)]).toThrow('Invalid sign unicode-range')
    }
  })

  it('covers the decoded source strings used by district, pavilion, portal and tenant signs', () => {
    // Only assigned shops from the generated place lists are painted. shopSigns.test.ts checks their runtime text.
    const inputs = sources.flatMap(files).filter(f => !f.includes('.test.') && !f.endsWith('places.generated.ts'))
    expect(inputs.some(f => f.endsWith('Mural.tsx'))).toBe(true)
    const missing = inputs.flatMap(f => missingSourceCharacters(f, readFileSync(f, 'utf8')).map(ch => f + ' ' + ch))
    expect(missing).toEqual([])
  })

  it('rejects escaped ideographs and unshipped script punctuation, including punctuation-only labels', () => {
    const notice = String.raw`const sign = { zh: '布告栏\u96ea—' }`
    expect(missingSourceCharacters('notice.ts', notice)).toEqual(['雪', '—'])
    expect(missingSourceCharacters('notice.ts', "const sign = { zh: '—', en: 'A—B' }")).toEqual(['—'])
  })
})
