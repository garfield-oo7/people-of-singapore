import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { expect, it, vi } from 'vitest'
import { tenantSign } from './shopSigns'
import { occupants as raffles } from './raffles/shopUnits'
import { occupants as tp, marketOccupant } from './tanjongpagar/shopUnits'
import { STOPS } from './tanjongpagar/layout'
import { signCell, type SgSign } from './textures'

vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))

const civicText = new Set([
  '80  CITY', '市区', 'BUS STOP', 'Tanjong Pagar MRT →', '← Tanjong Pagar MRT', '丹戎巴葛地铁站',
  'BLK 7 · LIFT LOBBY', '第七座 电梯', 'NOTICE BOARD', '布告栏', 'RESIDENTS’ COMMITTEE',
  'Tanjong Pagar Rd', '丹戎巴葛路', 'Craig Rd', '克力路', '120', 'Merlion Park', '鱼尾狮公园',
])

/** Includes named sign specs outside JSX as well as inline boards and street plates. */
function literalSignText() {
  const found: { text: string; where: string }[] = []
  for (const entry of readdirSync('src/game/sg', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.tsx?$/.test(entry.name) || /\.(generated|test)\.tsx?$/.test(entry.name)) continue
    const file = join(entry.parentPath, entry.name)
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    function visit(node: ts.Node) {
      if ((ts.isPropertyAssignment(node) || ts.isJsxAttribute(node)) && /^(en|zh|native|sub)$/.test(node.name.getText(source).replace(/['"]/g, ''))) {
        const value = node.initializer
        const expr = value && ts.isJsxExpression(value) ? value.expression : value
        if (expr && ts.isStringLiteralLike(expr)) found.push({ text: expr.text, where: file })
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return found
}

it('allows literal sign text only for civic and transport plates', () => {
  const literals = literalSignText()
  expect(literals.some(l => l.text === 'NOTICE BOARD')).toBe(true)
  for (const l of literals) expect(civicText.has(l.text), l.where + ' — ' + l.text).toBe(true)
})

it('fits the district tenants, market and civic plates in distinct atlas cells', async () => {
  const specs: SgSign[] = []
  for (const occupant of [...tp.values(), ...raffles.values(), marketOccupant]) {
    const sign = tenantSign(occupant)
    if (sign) specs.push(sign)
  }
  // One separate cell per literal occurrence (including translations) is an upper bound
  // for civic plates. The two poles get their numbers from the stop data.
  const plate = (en: string): SgSign => ({ en, fg: '#fff', bg: '#000' })
  literalSignText().forEach((l, i) => specs.push(plate(i + ' ' + l.text)))
  for (const { ref } of STOPS) if (ref) specs.push(plate(ref))
  // The district lands on a parallel branch. Include its actual shopfront inventory
  // whenever it is present, including the merged checkout.
  const bay = './marinabay/layout'
  if (existsSync('src/game/sg/marinabay/layout.ts')) {
    const { shopfronts } = await import(/* @vite-ignore */ bay) as { shopfronts: { name: string }[] }
    shopfronts.forEach(s => specs.push(plate(s.name)))
  }
  const unique = [...new Map(specs.map(s => [JSON.stringify(s), s])).values()]
  expect(new Set(unique.map(s => signCell(s).join(','))).size).toBe(unique.length)
})

it('reports the first sign that cannot be packed and keeps existing cells usable', async () => {
  vi.resetModules()
  const { signCell: reserve, SIGN_ATLAS_CAPACITY } = await import('./textures')
  const sign = (i: number) => ({ en: 'test ' + i, bg: 'white', fg: 'black' })
  const first = reserve(sign(0))
  for (let i = 1; i < SIGN_ATLAS_CAPACITY; i++) reserve(sign(i))
  expect(() => reserve(sign(SIGN_ATLAS_CAPACITY))).toThrow('Sign atlas is full')
  expect(reserve(sign(0))).toEqual(first)
})
