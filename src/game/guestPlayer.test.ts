import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isLook, lookFromCharacter } from './characters/look'
import { PLAYABLE, withGender } from './characters/roster'

vi.mock('@/lib/palette', () => import('../lib/palette'))
const db = vi.hoisted(() => ({ supabase: null as object | null }))
vi.mock('@/lib/supabase', () => db)

const store = new Map<string, string>()
const key = 'pos.guest.v1'
const accountKey = 'dob.draft'
const storage = {
  getItem: vi.fn((k: string) => store.get(k) ?? null),
  setItem: vi.fn((k: string, value: string) => store.set(k, value)),
}

beforeEach(() => {
  store.clear()
  store.set(accountKey, '{"name":"Member"}')
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', { location: { search: '' } })
})
afterEach(() => {
  db.supabase = null
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.resetModules()
})

it('saves just the local player and loads the saved outfit with a new chat id in another tab', async () => {
  const { useGuestPlayer, customOutfit } = await import('./guestPlayer')
  const guest = useGuestPlayer.getState()
  expect(guest.name).toBe('Guest')
  guest.begin()
  const look = { ...customOutfit('maker:f')!, top: 'teal' as const }
  guest.patch({ character: 'maker:f', look, name: '  林  ', philosophy: '  Accessible by default  ' })
  expect(useGuestPlayer.getState().look).toBeNull()
  expect(guest.save()).toBe('saved')
  expect(JSON.parse(store.get(key)!)).toEqual({ character: 'maker:f', look, name: '林', philosophy: 'Accessible by default' })
  expect(store.get(accountKey)).toBe('{"name":"Member"}')
  vi.resetModules()
  const tab = (await import('./guestPlayer')).useGuestPlayer
  expect(tab.getState()).toMatchObject({ name: '林', philosophy: 'Accessible by default', look, draft: null })
  expect(tab.getState().id).not.toBe(guest.id)
  tab.getState().begin()
  tab.getState().patch({ name: 'Do not save', character: 'bot', look: lookFromCharacter('bot') })
  tab.getState().cancel()
  expect(tab.getState()).toMatchObject({ name: '林', look, draft: null })
})

it.each(['gatepreview', 'configured'])('never reads or writes a local player in %s mode', async mode => {
  if (mode === 'configured') db.supabase = {}
  else window.location.search = '?gatepreview'
  const { useGuestPlayer } = await import('./guestPlayer')
  const guest = useGuestPlayer.getState()
  guest.begin()
  guest.patch({ name: 'No' })
  expect(guest.save()).toBe('invalid')
  expect(useGuestPlayer.getState()).toMatchObject({ draft: null, id: '', look: null })
  expect(storage.getItem).not.toHaveBeenCalled()
  expect(storage.setItem).not.toHaveBeenCalled()
})

it('recovers from corrupted storage, rejects blank names and keeps playing if writes fail', async () => {
  store.set(key, '{')
  const { useGuestPlayer } = await import('./guestPlayer')
  const guest = useGuestPlayer.getState()
  expect(guest.look).toBeNull()
  guest.begin()
  guest.patch({ name: ' \u200b ' })
  expect(guest.save()).toBe('invalid')
  guest.patch({ name: 'Test', character: 'invisible', look: lookFromCharacter('invisible') })
  expect(guest.save()).toBe('invalid')
  guest.patch({ character: 'developer', look: lookFromCharacter('developer') })
  storage.setItem.mockImplementationOnce(() => { throw Error('blocked') })
  expect(guest.save()).toBe('temporary')
  expect(useGuestPlayer.getState()).toMatchObject({ name: 'Test', draft: null, character: 'developer' })
})

it('offers a compatible outfit on every modular body and leaves the robot alone', async () => {
  const { customOutfit } = await import('./guestPlayer')
  for (const preset of PLAYABLE) {
    for (const gender of ['m', 'f'] as const) {
      const outfit = customOutfit(withGender(preset.id, gender))
      if (preset.rig === 'robot') expect(outfit).toBeNull()
      else expect(isLook(outfit), preset.id).toBe(true)
    }
  }
})
