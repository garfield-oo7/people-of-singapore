import { DEFAULT_CHARACTER, getCharacter, isPresetId, type PresetId } from './roster'

export const PART_SLOTS = ['head', 'body', 'legs', 'feet'] as const

export const COMPATIBLE_PARTS = {
  f: ['adventurer_f', 'creative', 'designer', 'formal_f', 'founder', 'hero'],
  m: ['developer', 'investor', 'maker', 'moonshot', 'pm', 'rockstar', 'swat_m'],
} as const

type Body = keyof typeof COMPATIBLE_PARTS
export type PartId<B extends Body = Body> = (typeof COMPATIBLE_PARTS)[B][number]

// Short shoes leave an open shin on these trousers. The rest of the donors
// are compatible with every shoe in their rig family.
export const FEET_BY_LEGS = {
  adventurer_f: ['adventurer_f', 'designer', 'hero'],
  designer: ['adventurer_f', 'designer', 'hero'],
  hero: ['adventurer_f', 'designer', 'hero'],
  moonshot: ['maker', 'moonshot', 'pm', 'rockstar', 'swat_m'],
  swat_m: ['maker', 'moonshot', 'pm', 'rockstar', 'swat_m'],
} as const satisfies Partial<Record<PartId, readonly PartId[]>>

type Footwear<Legs extends PartId, Family extends PartId> = Legs extends keyof typeof FEET_BY_LEGS
  ? (typeof FEET_BY_LEGS)[Legs][number] & Family
  : Family

type LowerBody<P extends PartId> = { [Legs in P]: { readonly legs: Legs; readonly feet: Footwear<Legs, P> } }[P]

const footwear: Partial<Record<PartId, readonly PartId[]>> = FEET_BY_LEGS

export function feetForLegs(legs: PartId): readonly PartId[] {
  return footwear[legs] ?? (hasPart(COMPATIBLE_PARTS.f, legs) ? COMPATIBLE_PARTS.f : COMPATIBLE_PARTS.m)
}

export const HAIR_COLORS = {
  ink: '#1F1A18', espresso: '#3B2A22', chestnut: '#6B4430', silver: '#A9A39A',
  flame: '#E8552E', rose: '#E59AA6', saffron: '#FFB020', powder: '#9EC3D9',
} as const

export const CLOTHING_COLORS = {
  cream: '#F3EDE1', grey: '#9AA0A8', charcoal: '#23262F', ink: '#2B2F45',
  blue: '#2E6FB7', slate: '#3E5C8A', powder: '#9EC3D9', teal: '#1F8A70',
  green: '#4E8A3E', ochre: '#D9A441', saffron: '#FFB020', terracotta: '#C8643C',
  flame: '#E8552E', rose: '#E59AA6',
} as const

export const SKIN_COLORS = {
  sand: '#D9A47E', tan: '#C68E68', bronze: '#B57E5A', amber: '#A86F4C',
  copper: '#8D5A3B', umber: '#7A4A30', mahogany: '#5E3824',
} as const

export type Paint<Palette> = 'default' | keyof Palette

type TailoredBody<P extends PartId> = {
  readonly version: 1
  readonly kind: 'tailored'
  readonly head: P
  readonly body: P
  readonly hair: Paint<typeof HAIR_COLORS>
  readonly top: Paint<typeof CLOTHING_COLORS>
  readonly bottom: Paint<typeof CLOTHING_COLORS>
  readonly shoes: Paint<typeof CLOTHING_COLORS>
  readonly skin: Paint<typeof SKIN_COLORS>
} & LowerBody<P>

export type TailoredLook = TailoredBody<PartId<'f'>> | TailoredBody<PartId<'m'>>

export type Look = TailoredLook | {
  readonly version: 1
  readonly kind: 'preset'
  readonly character: PresetId
}

export function lookFromCharacter(character: string): Look {
  const [style, body] = character.split(':')
  const variant = `${style}:${body}`
  const preset = isPresetId(variant) ? variant : isPresetId(style) ? style : DEFAULT_CHARACTER
  return { version: 1, kind: 'preset', character: preset }
}

export function partFile(part: PartId) {
  return `/models/characters/${part}.glb`
}

export function avatarModelFiles(look: Look): string[] {
  return look.kind === 'preset'
    ? [getCharacter(look.character).file]
    : [...new Set([look.body, look.head, look.legs, look.feet].map(partFile))]
}

const ALL_PARTS = [...COMPATIBLE_PARTS.f, ...COMPATIBLE_PARTS.m]
const TAILORED_KEYS = [...PART_SLOTS, 'hair', 'top', 'bottom', 'shoes', 'skin'] as const

export function lookKey(look: Look) {
  return look.kind === 'preset' ? look.character : JSON.stringify(TAILORED_KEYS.map((key) => look[key]))
}

function hasPart<P extends PartId>(parts: readonly P[], value: unknown): value is P {
  return parts.some((part) => part === value)
}

function hasPaint<P extends object>(palette: P, value: unknown): value is Paint<P> {
  return value === 'default' || (typeof value === 'string' && Object.hasOwn(palette, value))
}

/** Parse JSON at the profile boundary. Unknown versions, fields, IDs and cross-rig swaps are rejected. */
export function isLook(value: unknown): value is Look {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('version' in value) || value.version !== 1 || !('kind' in value)) return false
  const keys = Object.keys(value)
  if (value.kind === 'preset') {
    return keys.length === 3 && Object.hasOwn(value, 'version') && Object.hasOwn(value, 'kind') &&
      Object.hasOwn(value, 'character') && 'character' in value && isPresetId(value.character)
  }
  if (value.kind !== 'tailored' || keys.length !== TAILORED_KEYS.length + 2 ||
    !Object.hasOwn(value, 'version') || !Object.hasOwn(value, 'kind') ||
    !TAILORED_KEYS.every((key) => Object.hasOwn(value, key))) return false
  if (!('head' in value && 'body' in value && 'legs' in value && 'feet' in value)) return false
  const { head, body, legs, feet } = value
  const parts = Object.values(COMPATIBLE_PARTS).some((ids) => {
    const family: readonly PartId[] = ids
    return [head, body, legs, feet].every((part) => hasPart(family, part))
  })
  if (!parts || !hasPart(ALL_PARTS, legs) || !hasPart(feetForLegs(legs), feet)) return false
  return (
    'hair' in value && hasPaint(HAIR_COLORS, value.hair) &&
    'top' in value && hasPaint(CLOTHING_COLORS, value.top) &&
    'bottom' in value && hasPaint(CLOTHING_COLORS, value.bottom) &&
    'shoes' in value && hasPaint(CLOTHING_COLORS, value.shoes) &&
    'skin' in value && hasPaint(SKIN_COLORS, value.skin)
  )
}

/** Materials in each asset that take the slot's paint. Empty head lists are helmets. */
export const PART_PAINT = {
  adventurer_f: { preset: 'maker:f', head: ['Hair_Brown'], body: ['LightGreen', 'Green'], legs: ['Brown2', 'Brown_02'], feet: ['Brown2', 'Brown_02'] },
  creative: { preset: 'creative', head: ['Hair_Blond', 'Hair_Brown'], body: ['White'], legs: ['Orange'], feet: ['Grey'] },
  designer: { preset: 'designer', head: ['Pink', 'Black', 'Hair_Brown'], body: ['Pink'], legs: ['Black'], feet: ['Black'] },
  developer: { preset: 'developer', head: ['Hair', 'Eyebrows'], body: ['Purple'], legs: ['LightBlue'], feet: ['Purple'] },
  formal_f: { preset: 'pm:f', head: ['Red'], body: ['LimeGreen'], legs: ['LimeGreen'], feet: ['Red'] },
  founder: { preset: 'founder', head: ['Hair_Blond', 'Hair_Brown'], body: ['Black'], legs: ['Black'], feet: ['Black'] },
  hero: { preset: 'hero', head: ['Hair_Black'], body: ['Blue'], legs: ['Black'], feet: ['Black'] },
  investor: { preset: 'investor', head: ['Hair', 'Eyebrows'], body: ['Suit'], legs: ['Suit'], feet: ['Black'] },
  maker: { preset: 'maker', head: ['Hair', 'Eyebrows'], body: ['Green', 'LightGreen'], legs: ['Brown'], feet: ['Grey'] },
  moonshot: { preset: 'moonshot', head: [], body: ['SciFi_Main'], legs: ['SciFi_Main'], feet: ['SciFi_Light'] },
  pm: { preset: 'pm', head: ['Hair', 'Eyebrows'], body: ['LightBrown'], legs: ['LightBlue'], feet: ['Red_Dark'] },
  rockstar: { preset: 'rockstar', head: ['Red_Dark', 'Red', 'Eyebrows'], body: ['Black'], legs: ['LightBlue'], feet: ['Black'] },
  swat_m: { preset: 'hero:m', head: [], body: ['Swat'], legs: ['Swat'], feet: ['Swat_Black'] },
} satisfies Record<PartId, Record<(typeof PART_SLOTS)[number], readonly string[]> & { preset: PresetId }>

export const hasHairPaint = (head: PartId) => PART_PAINT[head].head.length > 0
