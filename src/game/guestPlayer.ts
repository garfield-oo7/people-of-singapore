import { create } from 'zustand'
import { guestOnly } from './accessMode'
import { COMPATIBLE_PARTS, isLook, lookFromCharacter, partFile, type Look, type TailoredLook } from './characters/look'
import { DEFAULT_CHARACTER, getCharacter, isPresetId } from './characters/roster'

const KEY = 'pos.guest.v1'
export const GUEST_NAME_MAX = 24
export const PHILOSOPHY_MAX = 160

type Player = {
  name: string
  philosophy: string
  character: string
  look: Look
}

type GuestPlayer = Omit<Player, 'look'> & {
  /** A new id per page, including in a duplicated tab. Never part of a saved profile. */
  id: string
  look: Look | null
  draft: Player | null
  begin: () => void
  patch: (changes: Partial<Player>) => void
  cancel: () => void
  save: () => 'saved' | 'temporary' | 'invalid'
}

export function customOutfit(character: string): TailoredLook | null {
  const file = getCharacter(character).file
  const part = [...COMPATIBLE_PARTS.f, ...COMPATIBLE_PARTS.m].find((id) => partFile(id) === file)
  if (!part) return null // The robot has its own rig and materials.
  const look = {
    version: 1, kind: 'tailored', head: part, body: part, legs: part, feet: part,
    hair: 'default', skin: 'default', top: 'default', bottom: 'default', shoes: 'default',
  }
  return isLook(look) && look.kind === 'tailored' ? look : null
}

function parsePlayer(value: unknown): Player | null {
  if (!value || typeof value !== 'object') return null
  const { character, look, name, philosophy } = value as Partial<Player>
  if (!isPresetId(character) || getCharacter(character).hidden || !isLook(look)) return null
  if (look.kind === 'preset') {
    if (look.character !== character) return null
  } else if (look.body !== customOutfit(character)?.body) return null
  if (typeof name !== 'string' || name.length > GUEST_NAME_MAX || !/[\p{L}\p{N}\p{So}]/u.test(name)) return null
  if (typeof philosophy !== 'string' || philosophy.length > PHILOSOPHY_MAX) return null
  return {
    name: name.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim(),
    philosophy: philosophy.trim(),
    character, look,
  }
}

function load() {
  if (!guestOnly || typeof window === 'undefined') return null
  try {
    return parsePlayer(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return null
  }
}

// Local-only games never read or write the account draft, register with the directory or sign in.
export const useGuestPlayer = create<GuestPlayer>((set, get) => ({
  id: guestOnly && typeof window !== 'undefined'
    ? 'guest-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('')
    : '',
  name: 'Guest',
  philosophy: '',
  character: 'invisible',
  look: null,
  ...load(),
  draft: null,
  begin: () => {
    if (!guestOnly) return
    const { name, philosophy, character, look } = get()
    set({ draft: look ? { name, philosophy, character, look } : {
      name: '', philosophy: '', character: DEFAULT_CHARACTER, look: lookFromCharacter(DEFAULT_CHARACTER),
    } })
  },
  patch: changes => {
    const { draft } = get()
    if (draft) set({ draft: { ...draft, ...changes } })
  },
  cancel: () => set({ draft: null }),
  save: () => {
    const player = guestOnly && parsePlayer(get().draft)
    if (!player) return 'invalid'
    set({ ...player, draft: null })
    try {
      localStorage.setItem(KEY, JSON.stringify(player))
      return 'saved'
    } catch {
      return 'temporary'
    }
  },
}))
