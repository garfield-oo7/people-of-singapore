import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// An application filed before its email was confirmed can't be accepted until the owner sends it again (security
// audit 2026-11-24, g03). Every such applicant must reach SEND IT AGAIN, including one whose account also has a
// pending profile from the old profile path; and once it is sent again, the screen must stop asking.

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
})

const db: { app: Record<string, unknown> | null; confirmedAt: string | null; fail?: boolean } = { app: null, confirmedAt: null }
const chain = () => {
  const q = {
    select: () => q,
    eq: () => q,
    order: () => q,
    limit: () => q,
    maybeSingle: async () => (db.fail ? { data: null, error: { message: 'network' } } : { data: db.app, error: null }),
  }
  return q
}
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => chain(),
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 't', user: { id: 'u1', email: 'a@dummy.test', email_confirmed_at: db.confirmedAt } } },
      }),
    },
  },
}))
const directory = { userId: 'u1' as string | null, me: null as { status: 'pending' | 'approved' } | null }
let step = 0
let sessionVersion = 0
vi.mock('./people/directory', () => ({ directorySessionVersion: () => sessionVersion, getPeople: () => [], useDirectory: { getState: () => directory } }))
vi.mock('./onboarding', () => ({
  beginFlow: () => {},
  redeemInvite: async () => ({ ok: true }),
  sendEmailCode: async () => {},
  sessionOf: async () => ({ access_token: 't', user: { id: 'u1', email: 'a@dummy.test' } }),
  submitApplication: async () => ({ ok: true }),
  useOnboarding: { getState: () => ({ draft: { email: '' }, patch: () => {}, setStep: (n: number) => { step = n } }) },
}))
const startCreate = vi.fn()
const showToast = vi.fn()
vi.mock('./store', () => ({ useGame: { getState: () => ({ showToast, startCreate }) } }))

const { filedBefore, hasApplicationToView, isMember, useAccess, viewApplication } = await import('./access')

const legacy = { status: 'under_review', reason: null, created_at: '2026-11-01T00:00:00+00:00' }

describe('Become visible', () => {
  beforeEach(() => {
    directory.userId = null
    useAccess.setState(useAccess.getInitialState())
  })

  afterEach(() => {
    directory.userId = 'u1'
    useAccess.setState(useAccess.getInitialState())
  })

  it('takes a signed-out visitor straight to email sign-in', () => {
    useAccess.getState().open(false)
    expect(useAccess.getState()).toMatchObject({ stage: 'signin', signin: 'idle' })
  })

  it.each(['invite', 'pay'] as const)('starts %s at the first step from sign-in', path => {
    useAccess.setState({ stage: 'signin', signin: 'unknown' })
    step = 3
    useAccess.getState().choose(path)
    expect(useAccess.getState()).toMatchObject({ stage: path === 'invite' ? 'code' : 'steps', path })
    expect(step).toBe(0)
  })

  it('keeps the sign-up choices for signed-in players without a profile', () => {
    directory.userId = 'u1'
    useAccess.getState().open(false)
    expect(useAccess.getState().stage).toBe('gate')
  })

  it('honours invite links before default sign-in', () => {
    useAccess.setState({ linkCode: 'SGP-AB' })
    useAccess.getState().open(false)
    expect(useAccess.getState()).toMatchObject({ stage: 'code', code: 'SGP-AB' })
  })

  it('preserves the status screen and explicit sign-in for a returning applicant', () => {
    useAccess.setState({ status: 'review' })
    useAccess.getState().open(false)
    expect(useAccess.getState()).toMatchObject({ stage: 'result', result: 'review' })
    useAccess.setState({ signinNext: true })
    useAccess.getState().open(false)
    expect(useAccess.getState()).toMatchObject({ stage: 'signin', signinNext: false })
  })
})

describe('sending an application on an unreliable connection', () => {
  beforeEach(() => {
    directory.me = null
    db.app = { ...legacy }
    db.confirmedAt = '2026-10-30T00:00:00Z'
    useAccess.setState({ status: 'applied', stage: 'result', result: 'saved', paying: false, payError: null })
  })

  it.each([null, Response.json({ error: 'save_failed' }, { status: 500 })])('keeps the saved application available for retry after %s', async response => {
    const send = vi.fn()
    if (response) send.mockResolvedValueOnce(response)
    else send.mockRejectedValueOnce(new TypeError('offline'))
    send.mockResolvedValueOnce(Response.json({ status: 'under_review' }))
    vi.stubGlobal('fetch', send)
    await useAccess.getState().pay()
    expect(useAccess.getState()).toMatchObject({ paying: false, status: 'applied', result: 'saved', payError: expect.stringMatching(/review/i) })
    await useAccess.getState().pay()
    expect(useAccess.getState()).toMatchObject({ paying: false, status: 'review', result: 'review', payError: null })
  })

  it('ignores an approval queue response after switching accounts', async () => {
    vi.stubGlobal('fetch', async () => {
      sessionVersion++
      useAccess.setState({ status: 'ghost', result: null, paying: false })
      return Response.json({ status: 'under_review' })
    })
    await useAccess.getState().pay()
    expect(useAccess.getState()).toMatchObject({ status: 'ghost', result: null, paying: false })
  })

  it('reports an unconfirmed payment when the response is lost', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline') })
    await useAccess.getState().confirmPayment('payment-id')
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/confirm/i), 'bad')
  })
})

describe('an applicant whose application predates their confirmed email', () => {
  beforeEach(() => {
    db.app = { ...legacy }
    db.confirmedAt = '2026-11-20T00:00:00Z'
    useAccess.setState({ status: 'ghost', resend: false })
  })

  it('is asked to send it again', async () => {
    directory.me = null
    await useAccess.getState().loadApplication()
    expect(useAccess.getState()).toMatchObject({ status: 'review', resend: true })
  })

  it('is asked to send it again when the account also has a pending profile', async () => {
    directory.me = { status: 'pending' }
    await useAccess.getState().loadApplication()
    expect(useAccess.getState()).toMatchObject({ status: 'review', resend: true })
    expect(isMember(directory.me, useAccess.getState().status)).toBe(false)
  })

  it('keeps the profile path for a pending profile with no application', async () => {
    directory.me = { status: 'pending' }
    db.app = null
    await useAccess.getState().loadApplication()
    expect(isMember(directory.me, useAccess.getState().status)).toBe(true)
  })

  it('stops being asked once checkout sends a current application to review', async () => {
    useAccess.setState({ status: 'review', resend: true })
    db.app = { ...legacy, created_at: '2026-11-21T00:00:00+00:00' }
    vi.stubGlobal('fetch', async () => ({ json: async () => ({ status: 'under_review' }) }))
    await useAccess.getState().pay()
    expect(useAccess.getState()).toMatchObject({ status: 'review', resend: false, result: 'review' })
  })

  it('is still asked after checkout sends an old saved draft to review (checkout keeps its date)', async () => {
    useAccess.setState({ status: 'applied', resend: false })
    vi.stubGlobal('fetch', async () => ({ json: async () => ({ status: 'under_review' }) }))
    await useAccess.getState().pay()
    expect(useAccess.getState()).toMatchObject({ status: 'review', resend: true, result: 'review' })
  })

  it('keeps the review screen when the read after checkout fails', async () => {
    useAccess.setState({ status: 'applied', resend: false })
    db.fail = true
    vi.stubGlobal('fetch', async () => ({ json: async () => ({ status: 'under_review' }) }))
    await useAccess.getState().pay()
    db.fail = false
    expect(useAccess.getState()).toMatchObject({ status: 'review', result: 'review' })
  })

  it('opens the profile editor when a pending-profile applicant chose Edit, and the status otherwise', () => {
    const pending = { status: 'pending' as const }
    useAccess.setState({ status: 'rejected', editing: true })
    useAccess.getState().open(isMember(pending, 'rejected'))
    expect(useAccess.getState().stage).toBe('steps')
    useAccess.setState({ editing: false })
    useAccess.getState().open(isMember(pending, 'rejected'))
    expect(useAccess.getState()).toMatchObject({ stage: 'result', result: 'rejected' })
  })
})

describe('filedBefore compares instants as the database does', () => {
  it('to the microsecond, whatever the format', () => {
    expect(filedBefore('2026-11-20T00:00:00.000100+00:00', '2026-11-20T00:00:00.000900Z')).toBe(true)
    expect(filedBefore('2026-11-20T00:00:00.000900+00:00', '2026-11-20T00:00:00.000100Z')).toBe(false)
    expect(filedBefore('2026-11-20T08:00:00+08:00', '2026-11-20T00:00:00.5Z')).toBe(true)
    expect(filedBefore('2026-11-20T00:00:00Z', null)).toBe(true)
  })
})

describe('Your profile offers the application to a pending-profile applicant', () => {
  const pending = { status: 'pending' as const }

  it('when there is one to see', () => {
    for (const st of ['applied', 'review', 'rejected'] as const) expect(hasApplicationToView(pending, st)).toBe(true)
    expect(hasApplicationToView(pending, 'ghost')).toBe(false)
    expect(hasApplicationToView({ status: 'approved' }, 'review')).toBe(false)
    expect(hasApplicationToView(null, 'review')).toBe(false)
  })

  it('and opens it at the application, not the editor, with SEND IT AGAIN still there', () => {
    useAccess.setState({ status: 'review', resend: true, editing: true })
    viewApplication()
    expect(startCreate).toHaveBeenCalled()
    useAccess.getState().open(isMember(pending, useAccess.getState().status))
    expect(useAccess.getState()).toMatchObject({ stage: 'result', result: 'review', resend: true })
  })
})
