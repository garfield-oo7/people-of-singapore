import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  member: { id: 'resident-id', email: 'resident@example.test' },
  session: null as { user: { id: string; email: string }; access_token: string } | null,
  effect: vi.fn<(run: () => () => void) => void>(),
  subscribe: vi.fn<(callback: (event: string, session: unknown) => Promise<void>) => { data: { subscription: { unsubscribe: () => void } } }>(),
  profiles: vi.fn(),
  status: 'ghost',
  chat: vi.fn(),
  startChat: vi.fn(),
  setAuth: vi.fn(),
  channel: vi.fn(),
  removeChannel: vi.fn(),
  stopChat: vi.fn(),
  loadApplication: vi.fn(),
  pendingAction: vi.fn(),
  save: vi.fn(),
  pay: vi.fn(),
  showToast: vi.fn(),
  setAccess: vi.fn(),
}))
vi.mock('react', () => ({ useEffect: db.effect }))
vi.mock('@/lib/apply', () => ({ APPLICATIONS_FREE: true }))
vi.mock('@/lib/palette', () => import('../lib/palette'))
vi.mock('@shared/net/config', () => import('../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: db.session } }), onAuthStateChange: db.subscribe },
    from: () => ({ select: (...args: unknown[]) => Object.assign(db.profiles(...args), { setHeader() { return this }, retry() { return this } }) }),
    realtime: { setAuth: db.setAuth }, channel: db.channel, removeChannel: db.removeChannel,
  },
}))
vi.mock('./chat', () => ({ startChat: db.startChat, catchUpChat: db.chat, stopChat: db.stopChat }))
vi.mock('./connect', () => ({ useConnect: { getState: () => ({ loadSettings: vi.fn(), load: vi.fn(), reset: vi.fn(), setLive: vi.fn() }) } }))
vi.mock('./access', () => ({ useAccess: { setState: db.setAccess, getState: () => ({ loadApplication: db.loadApplication, status: db.status, pay: db.pay, result: 'confirm' }) } }))
vi.mock('./onboarding', () => ({ pendingAction: db.pendingAction, submitApplication: db.save, clearOnboardingDraft: vi.fn(), useOnboarding: { getState: () => ({ draft: {} }) } }))
vi.mock('@shared/net/protocol', () => import('../../shared/net/protocol'))
vi.mock('./people/bodies', () => ({ player: {} }))
vi.mock('./net/remotes', () => ({ clearRemotes: () => {} }))
vi.mock('./store', () => ({ useGame: { setState: vi.fn(), getState: () => ({ phase: 'play', district: 'raffles', showToast: db.showToast }), subscribe: () => () => {} } }))

import './districts'
import { useDirectory } from './people/directory'
import { Session } from './Session'

const row = { ...db.member, name: 'Resident', role: 'Designer', location: 'Raffles Place', status: 'approved', spot: 'junction', character: 'designer', created_at: '2026-11-01' }
const restored = { user: db.member, access_token: 'fixture' }
let unmount: () => void
let stopRoom: (() => void) | undefined

beforeEach(() => {
  vi.resetAllMocks()
  db.session = restored
  db.status = 'ghost'
  vi.useFakeTimers()
  useDirectory.setState(useDirectory.getInitialState())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
  vi.stubGlobal('window', { location: { search: '' } })
  db.subscribe.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
  Session()
  unmount = db.effect.mock.calls[0][0]()
})
afterEach(() => {
  stopRoom?.()
  stopRoom = undefined
  unmount()
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('leaves a saved draft ready to retry if review submission fails after email verification', async () => {
  db.pendingAction.mockReturnValue('apply')
  db.save.mockResolvedValue({ ok: true, status: 'draft' })
  db.profiles.mockResolvedValue({ data: [], error: null })
  await db.subscribe.mock.calls[0][0]('SIGNED_IN', restored)
  await vi.advanceTimersByTimeAsync(0)
  expect(db.pay).toHaveBeenCalledWith(db.member.email)
  expect(db.setAccess).toHaveBeenCalledWith(expect.objectContaining({ status: 'applied', stage: 'result', result: 'saved' }))
  expect(db.showToast).not.toHaveBeenCalledWith(expect.stringMatching(/sent for review/i), 'good')
})

it('returns to the application if saving fails after email verification', async () => {
  db.pendingAction.mockReturnValue('apply')
  db.save.mockResolvedValue({ ok: false, error: 'Offline' })
  db.profiles.mockResolvedValue({ data: [], error: null })
  await db.subscribe.mock.calls[0][0]('SIGNED_IN', restored)
  await vi.advanceTimersByTimeAsync(0)
  expect(db.pay).not.toHaveBeenCalled()
  expect(db.setAccess).toHaveBeenCalledWith(expect.objectContaining({ stage: 'steps', result: null }))
})

it('restores an approved member during boot when the first profiles read fails temporarily', async () => {
  db.profiles.mockResolvedValueOnce({ data: null, status: 500, error: { code: 'XX000' } })
    .mockResolvedValueOnce({ data: [row], error: null })
  await db.subscribe.mock.calls[0][0]('INITIAL_SESSION', restored)
  await vi.advanceTimersByTimeAsync(0)
  expect(db.profiles).toHaveBeenCalledTimes(2)
  expect(useDirectory.getState()).toMatchObject({ me: { id: row.id, status: 'approved' }, error: null })
})

it.each([
  { code: 'PGRST205', status: 404, expected: 'setup' },
  { code: '42P01', status: 500, expected: 'setup' },
  { code: '42501', status: 403, expected: 'network' },
])('finishes boot after a single non-transient $code response', async ({ code, status, expected }) => {
  db.profiles.mockResolvedValue({ data: null, status, error: { code } })
  await db.subscribe.mock.calls[0][0]('INITIAL_SESSION', restored)
  await vi.advanceTimersByTimeAsync(0)
  expect(db.profiles).toHaveBeenCalledTimes(1)
  expect(useDirectory.getState().error).toBe(expected)
})

it('stops retrying after a second transient response', async () => {
  db.profiles.mockResolvedValue({ data: null, status: 503, error: { code: 'PGRST001' } })
  await db.subscribe.mock.calls[0][0]('INITIAL_SESSION', restored)
  await vi.advanceTimersByTimeAsync(0)
  expect(db.profiles).toHaveBeenCalledTimes(2)
  expect(useDirectory.getState().error).toBe('network')
})

it.each([null, restored])('reads profiles once at boot with session %j, on hidden ticks, and on visibility return', async session => {
  db.session = session
  db.profiles.mockResolvedValue({ data: session ? [row] : [], error: null })
  const fullReads = () => db.profiles.mock.calls.filter(([columns]) => columns === '*').length
  await db.subscribe.mock.calls[0][0]('INITIAL_SESSION', session)
  await vi.advanceTimersByTimeAsync(0)
  expect(fullReads()).toBe(1)
  expect(db.loadApplication).toHaveBeenCalledTimes(1)
  const sync = session ? db.chat : db.stopChat
  const doc = document as { visibilityState: string; dispatchEvent: (e: Event) => boolean }
  doc.visibilityState = 'hidden'
  doc.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(fullReads()).toBe(2)
  expect(sync).toHaveBeenCalledTimes(2)
  doc.visibilityState = 'visible'
  doc.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(0)
  expect(fullReads()).toBe(3)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(fullReads()).toBe(4)
  unmount()
  unmount = () => {}
  expect(db.subscribe.mock.results[0].value.data.subscription.unsubscribe).toHaveBeenCalledOnce()
  doc.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(fullReads()).toBe(4)
})

it.each([true, false])('starts member sync when a hidden applicant is approved (pending profile %s)', async hasProfile => {
  db.status = 'review'
  vi.stubEnv('NEXT_PUBLIC_REALTIME_URL', 'http://127.0.0.1:4238')
  const requests: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(new URL(url).pathname)
    return Response.json({ counts: {}, rooms: {}, online: {}, room: 'raffles#1' })
  })
  vi.stubGlobal('WebSocket', class { close() {} })
  const { startNet } = await import('./net/client')
  stopRoom = startNet()
  let approved = false
  db.profiles.mockImplementation(() => Promise.resolve({
    data: approved ? [row] : hasProfile ? [{ ...row, status: 'pending' }] : [], error: null,
  }))
  const syncStates: (string | null)[] = []
  db.chat.mockImplementation(() => { syncStates.push(useDirectory.getState().me?.status ?? null) })
  await db.subscribe.mock.calls[0][0]('INITIAL_SESSION', restored)
  await vi.advanceTimersByTimeAsync(0)
  Object.assign(document, { visibilityState: 'hidden' })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(db.profiles.mock.calls.map(([columns]) => columns)).toEqual(['*', '*'])
  expect(syncStates).not.toContain('approved')
  expect(requests).not.toContain('/assign')
  approved = true
  await vi.advanceTimersByTimeAsync(60_000)
  expect(syncStates.at(-1)).toBe('approved')
  expect(requests.filter(path => path === '/assign')).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(db.profiles.mock.calls.map(([columns]) => columns)).toEqual(['*', '*', '*', '*'])
})

it('closes the live room and private chat on a hidden tick even when status-only reads would return 503', async () => {
  vi.stubEnv('NEXT_PUBLIC_REALTIME_URL', 'http://127.0.0.1:4238')
  vi.stubGlobal('fetch', async () => Response.json({ counts: {}, rooms: {}, online: {}, room: 'raffles#1' }))
  const closed = vi.fn()
  const sockets: LocalSocket[] = []
  class LocalSocket {
    static OPEN = 1
    readyState = 1
    onmessage: ((message: { data: ArrayBuffer }) => void) | null = null
    close = closed
    send = vi.fn()
    constructor() { sockets.push(this) }
  }
  vi.stubGlobal('WebSocket', LocalSocket)
  const { encodeWelcome } = await import('@shared/net/protocol')
  const { startNet } = await import('./net/client')
  const { useNet } = await import('./net/useNet')
  const chat = await vi.importActual<typeof import('./chat')>('./chat')
  const channel = { on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() }
  db.startChat.mockImplementation(chat.startChat)
  db.stopChat.mockImplementation(chat.stopChat)
  db.channel.mockReturnValue(channel)
  stopRoom = startNet()
  let status = 'approved'
  db.profiles.mockImplementation((columns: string) => columns === 'status'
    ? { eq: () => ({ maybeSingle: async () => ({ data: null, status: 503, error: { code: 'PGRST001' } }) }) }
    : Promise.resolve({ data: [{ ...row, status }], error: null }))
  try {
    await db.subscribe.mock.calls[0][0]('INITIAL_SESSION', restored)
    await vi.advanceTimersByTimeAsync(0)
    sockets[0].onmessage!({ data: encodeWelcome(1, true, 1) })
    expect(useNet.getState().status).toBe('live')
    expect(channel.subscribe).toHaveBeenCalledOnce()
    Object.assign(document, { visibilityState: 'hidden' })
    status = 'hidden'
    await vi.advanceTimersByTimeAsync(60_000)
    expect(useDirectory.getState().me?.status).toBe('hidden')
    expect(useNet.getState().status).toBe('off')
    expect(closed).toHaveBeenCalledOnce()
    expect(db.removeChannel).toHaveBeenCalledExactlyOnceWith(channel)
    expect(db.profiles.mock.calls).toEqual([['*'], ['*']])
    status = 'approved'
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sockets).toHaveLength(2)
    sockets[1].onmessage!({ data: encodeWelcome(2, true, 1) })
    expect(useNet.getState().status).toBe('live')
    expect(channel.subscribe).toHaveBeenCalledTimes(2)
  } finally {
    chat.stopChat()
  }
})
