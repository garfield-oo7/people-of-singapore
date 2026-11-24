import { expect, it, vi } from 'vitest'
import { avatarModelFiles, feetForLegs, hasHairPaint, isLook, lookFromCharacter, type Look } from './look'
import { getCharacter, ROSTER } from './roster'

vi.mock('@/lib/palette', () => import('../../lib/palette'))

const look = {
  version: 1, kind: 'tailored', head: 'hero', body: 'designer', legs: 'creative', feet: 'designer',
  hair: 'ink', top: 'powder', bottom: 'default', shoes: 'ochre', skin: 'sand',
} satisfies Look

it('round trips a tailored look and loads only its distinct part assets', () => {
  const json: unknown = JSON.parse(JSON.stringify(look))
  expect(isLook(json)).toBe(true)
  expect(avatarModelFiles(look)).toEqual([
    '/models/characters/designer.glb', '/models/characters/hero.glb', '/models/characters/creative.glb',
  ])
  expect(hasHairPaint('hero')).toBe(true)
  expect(hasHairPaint('moonshot')).toBe(false)
  expect(hasHairPaint('swat_m')).toBe(false)
  expect(feetForLegs('hero')).toEqual(['adventurer_f', 'designer', 'hero'])
  expect(isLook({ ...look, legs: 'hero', feet: 'formal_f' })).toBe(false)
  expect(isLook({ ...look, legs: 'hero', feet: 'designer' })).toBe(true)
})

it('rejects unrecognised data, paints, parts and rig combinations', () => {
  for (const value of [
    null, [], 'designer', {}, { ...look, version: 2 }, { ...look, extra: true },
    { ...look, legs: 'developer' }, { ...look, shoes: 'rosebud' }, { ...look, hair: 'constructor' },
    { ...look, skin: 'ink' }, { ...look, head: 'bot' }, { ...look, feet: undefined },
    { version: 1, kind: 'preset', character: 'bot', hair: 'ink' },
    { version: 1, kind: 'preset', character: 'bot:f' },
    { version: 1, kind: 'preset', character: 'unknown' },
  ]) expect(isLook(value), JSON.stringify(value)).toBe(false)
})

it('rejects Rockstar shoes with either long male trouser leg', () => {
  for (const legs of ['moonshot', 'swat_m']) {
    const outfit = { ...look, head: 'developer', body: 'maker', legs }
    expect(isLook({ ...outfit, feet: 'rockstar' })).toBe(false)
    expect(isLook({ ...outfit, feet: 'moonshot' })).toBe(true)
  }
})

it('keeps every saved preset and explicit body variant, and provides the legacy fallback', () => {
  for (const id of ROSTER.flatMap(({ id, alt }) => alt ? [id, `${id}:f`, `${id}:m`] : [id])) {
    const preset = lookFromCharacter(id)
    expect(preset).toEqual({ version: 1, kind: 'preset', character: id })
    expect(isLook(JSON.parse(JSON.stringify(preset)))).toBe(true)
    expect(avatarModelFiles(preset)).toEqual([getCharacter(id).file])
  }
  expect(avatarModelFiles(lookFromCharacter('designer:m'))).toEqual(['/models/characters/rockstar.glb'])
  expect(avatarModelFiles(lookFromCharacter('hero:m'))).toEqual(['/models/characters/swat_m.glb'])
  expect(avatarModelFiles(lookFromCharacter('invisible'))).toEqual(['/models/characters/developer.glb'])
  expect(avatarModelFiles(lookFromCharacter('bot'))).toEqual(['/models/robot.glb'])
  expect(lookFromCharacter('discontinued')).toEqual(lookFromCharacter('designer'))
})
