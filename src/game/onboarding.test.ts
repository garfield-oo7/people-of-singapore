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
// the account this browser is signed in as right now (another tab can change it at any time)
const current = { email: 'alice@dummy.test' }
const directory = { me: null as object | null, userId: 'id-alice@dummy.test', sessionVersion: 0 }
const rpc = vi.fn(async () => ({ data: { ok: true, status: 'submitted' }, error: null }))
const profileWrite = vi.fn(async (_name: string, _value: string) => ({ error: null }))
const settings = vi.fn(() => ({ setHeader: profileWrite }))
const update = vi.fn((_body: object) => ({ eq: () => ({ setHeader: profileWrite }) }))
const fetchSpy = vi.fn(async () => ({ json: async () => ({ ok: true }) }))
vi.stubGlobal('fetch', fetchSpy)
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signOut: async () => ({ error: null }),
      getSession: async () => ({ data: { session: { access_token: 'token-' + current.email, user: { id: 'id-' + current.email, email: current.email } } } }),
    },
    rpc: (...a: unknown[]) => rpc(...(a as [])),
    from: (name: string) => name === 'member_settings' ? { upsert: settings } : ({ update, insert: () => ({ setHeader: profileWrite }) }),
  },
}))
vi.mock('@/lib/apply', () => ({ APPLICATIONS_FREE: true }))
vi.mock('./people/directory', () => ({
  directorySessionVersion: () => directory.sessionVersion,
  refreshDirectory: async () => {},
  useDirectory: { getState: () => ({ userId: directory.userId, me: directory.me }), subscribe: () => () => {} },
}))
vi.mock('./districts/active', () => ({ getDistrict: () => ({ spots: {} }) }))
vi.mock('./districts/registry', () => ({ homeDistrict: () => 'raffles', placeName: (s: string) => s }))
vi.mock('./characters/roster', () => ({ DEFAULT_CHARACTER: 'designer', genderOf: () => 'f' }))

const { beginFlow, pendingAction, redeemInvite, signOut, submitApplication, submitProfile, useOnboarding } = await import('./onboarding')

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

describe('starting a way in', () => {
  beforeEach(() => store.clear())

  it('drops an abandoned application when an invite is started for the same email', () => {
    useOnboarding.getState().patch({ ...alice, pendingInvite: '', pendingSubmit: false })
    beginFlow('pay')
    beginFlow('invite', 'SGP-BBBB22')
    useOnboarding.getState().patch({ pendingSubmit: true })
    expect(pendingAction(useOnboarding.getState().draft, 'alice@dummy.test')).toBe('invite')
  })

  it('drops an abandoned invite when an application is started', () => {
    beginFlow('invite', 'SGP-BBBB22')
    beginFlow('pay')
    useOnboarding.getState().patch({ pendingSubmit: true, pendingFor: 'alice@dummy.test' })
    expect(pendingAction(useOnboarding.getState().draft, 'alice@dummy.test')).toBe('apply')
    expect(useOnboarding.getState().draft.pendingInvite).toBe('')
  })
})

describe('finishing a pending action binds it to the account it was checked for', () => {
  beforeEach(() => {
    store.clear()
    rpc.mockClear()
    fetchSpy.mockClear()
    useOnboarding.getState().patch({ ...alice, name: 'Alice A', role: 'Designer' })
  })

  it('does not redeem the invite after another tab switched the account', async () => {
    current.email = 'bob@dummy.test'
    expect((await redeemInvite('alice@dummy.test')).ok).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('does not apply after another tab switched the account', async () => {
    current.email = 'bob@dummy.test'
    expect((await submitApplication('alice@dummy.test')).ok).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('does not save the profile after another tab switched the account', async () => {
    current.email = 'bob@dummy.test'
    expect((await submitProfile('alice@dummy.test')).ok).toBe(false)
  })

  it('does not save an open editor under the new account', async () => {
    profileWrite.mockClear()
    current.email = 'bob@dummy.test'
    expect((await submitProfile()).ok).toBe(false)
    expect(profileWrite).not.toHaveBeenCalled()
  })

  it('pins a profile write to the account that prepared the draft', async () => {
    profileWrite.mockClear()
    current.email = 'alice@dummy.test'
    expect((await submitProfile()).ok).toBe(true)
    expect(profileWrite).toHaveBeenCalledWith('Authorization', 'Bearer token-alice@dummy.test')
  })

  it('tells the server whom an application is for, so a switch after the check is refused there too', async () => {
    current.email = 'alice@dummy.test'
    await submitApplication('ALICE@dummy.test')
    const [, args] = rpc.mock.calls[0] as unknown as [string, { p_answers: { for?: string } }]
    expect(args.p_answers.for).toBe('alice@dummy.test')
  })

  it('leaves the new draft alone if the previous applicant’s request finishes late', async () => {
    current.email = 'alice@dummy.test'
    rpc.mockImplementationOnce(async () => {
      directory.sessionVersion++
      useOnboarding.getState().patch({ email: 'bob@dummy.test', appWhy: 'Bob’s answer' })
      return { data: { ok: true, status: 'submitted' }, error: null }
    })
    expect((await submitApplication('alice@dummy.test')).ok).toBe(false)
    expect(useOnboarding.getState().draft.appWhy).toBe('Bob’s answer')
  })
})

it('writes avatar colours to a public profile and a private belief only to the matching account settings', async () => {
  current.email = 'alice@dummy.test'
  directory.me = { id: directory.userId }
  const look = { version: 1, kind: 'tailored', head: 'designer', body: 'designer', legs: 'designer', feet: 'designer',
    hair: 'default', skin: 'default', top: 'teal', bottom: 'default', shoes: 'default' } as const
  try {
    useOnboarding.getState().patch({ look })
    const value = 'Design should welcome everyone'
    expect((await submitProfile(undefined, { owner: directory.userId, value })).ok).toBe(true)
    expect(update.mock.calls.at(-1)?.[0]).toMatchObject({ look })
    expect(JSON.stringify(update.mock.calls)).not.toContain(value)
    expect([...store.values()].join()).not.toContain(value)
    expect(settings).toHaveBeenCalledWith({ user_id: directory.userId, philosophy: value })
    await submitProfile(undefined, { owner: 'another user', value })
    expect(settings).toHaveBeenCalledTimes(1)
    useOnboarding.getState().patch({ character: 'developer' })
    expect(useOnboarding.getState().draft.look).toBeNull()
  } finally {
    directory.me = null
  }
})
