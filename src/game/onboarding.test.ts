import { beforeEach, describe, expect, it, vi } from 'vitest'

// The onboarding draft belongs to one person. Signing out forgets it, and a sign-in only finishes what was started
// for that same email: on a shared browser, the next person must not see the last one's email, WhatsApp or answer,
// or have their invite redeemed onto their own account (security audit 2026-11-24, g12).

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
})
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signOut: async () => ({ error: null }) } } }))
vi.mock('@/lib/apply', () => ({ APPLICATIONS_FREE: true }))
vi.mock('./people/directory', () => ({ refreshDirectory: async () => {}, useDirectory: { getState: () => ({}) } }))
vi.mock('./districts/active', () => ({ getDistrict: () => ({ spots: {} }) }))
vi.mock('./districts/registry', () => ({ homeDistrict: () => 'raffles', placeName: (s: string) => s }))
vi.mock('./characters/roster', () => ({ DEFAULT_CHARACTER: 'designer', genderOf: () => 'f' }))

const { pendingAction, signOut, useOnboarding } = await import('./onboarding')

const alice = {
  email: 'alice@dummy.test',
  whatsapp: '+6590000001',
  appWhy: 'dummy application answer from A',
  pendingSubmit: true,
  pendingInvite: 'SGP-AAAAAA',
  pendingFor: 'alice@dummy.test',
}

describe('signOut', () => {
  beforeEach(() => store.clear())

  it('forgets the draft and the per-person hints this browser kept', async () => {
    useOnboarding.getState().patch(alice)
    for (const k of ['pob.applied', 'pob.signin', 'dob.status']) store.set(k, '1')
    await signOut()
    expect([...store.keys()]).toEqual([])
    const d = useOnboarding.getState().draft
    expect([d.email, d.whatsapp, d.appWhy, d.pendingInvite, d.pendingSubmit]).toEqual(['', '', '', '', false])
  })
})

describe('pendingAction', () => {
  const draft = () => ({ ...useOnboarding.getState().draft, ...alice })

  it('finishes an invite only for the email the code went to', () => {
    expect(pendingAction(draft(), 'ALICE@dummy.test')).toBe('invite')
    expect(pendingAction(draft(), 'bob@dummy.test')).toBe('stale')
    expect(pendingAction(draft(), undefined)).toBe('stale')
  })

  it('finishes an application only for the email the code went to', () => {
    const d = { ...draft(), pendingSubmit: false, pendingInvite: '', pendingApply: true }
    expect(pendingAction(d, 'alice@dummy.test')).toBe('apply')
    expect(pendingAction(d, 'bob@dummy.test')).toBe('stale')
  })

  it('has nothing to do without a pending action', () => {
    expect(pendingAction({ ...draft(), pendingSubmit: false, pendingInvite: '' }, 'alice@dummy.test')).toBe(null)
  })
})
