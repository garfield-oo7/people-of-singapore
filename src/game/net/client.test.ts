import { afterEach, expect, it, vi } from 'vitest'
import { useNet } from './useNet'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'test' } } }) } },
}))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
vi.mock('@shared/net/protocol', () => import('../../../shared/net/protocol'))
vi.mock('../districts/active', () => ({}))
vi.mock('../people/bodies', () => ({ player: {} }))
const session = vi.hoisted(() => ({ version: 0 }))
vi.mock('../people/directory', () => ({
  directorySessionVersion: () => session.version,
  useDirectory: { getState: () => ({ me: { status: 'approved' } }), subscribe: () => () => {} },
}))
vi.mock('../store', () => ({
  useGame: { getState: () => ({ phase: 'play', district: 'raffles' }), subscribe: () => () => {} },
}))
vi.mock('./remotes', () => ({ clearRemotes: () => {} }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  useNet.setState(useNet.getInitialState(), true)
})

it('pauses only city polling while hidden and immediately refreshes on return', async () => {
  vi.useFakeTimers()
  vi.stubEnv('NEXT_PUBLIC_REALTIME_URL', 'http://127.0.0.1:4238')
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  vi.stubGlobal('document', doc)
  vi.stubGlobal('WebSocket', class {
    close() {}
  })
  const paths: string[] = []
  let city = { counts: { raffles: 1 }, rooms: { 'raffles#1': 1 }, online: { a: 'raffles' } }
  vi.stubGlobal('fetch', async (url: string) => {
    const { pathname } = new URL(url)
    paths.push(pathname)
    return Response.json({ ...city, room: 'raffles#1' })
  })

  const { startNet } = await import('./client')
  const stop = startNet()
  try {
    await vi.advanceTimersByTimeAsync(0)
    expect(paths.sort()).toEqual(['/assign', '/city'])
    const initialOnline = useNet.getState().online

    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(paths).toHaveLength(2)

    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(paths.slice(2)).toEqual(['/city'])
    expect(useNet.getState().online).toBe(initialOnline)

    city = { ...city, online: { a: 'marinabay' } }
    await vi.advanceTimersByTimeAsync(15_000)
    expect(paths.slice(2)).toEqual(['/city', '/city'])
    expect(useNet.getState().online).toEqual({ a: 'marinabay' })

    const earlierAccount = Promise.withResolvers<Response>()
    vi.stubGlobal('fetch', () => earlierAccount.promise)
    await vi.advanceTimersByTimeAsync(15_000)
    session.version++
    earlierAccount.resolve(Response.json({ ...city, online: { old: 'raffles' } }))
    await vi.advanceTimersByTimeAsync(0)
    expect(useNet.getState().online).toEqual({ a: 'marinabay' })
  } finally {
    stop()
  }
})

it('rejoins after the city recognises a newly approved player without a reload', async () => {
  vi.useFakeTimers()
  vi.stubEnv('NEXT_PUBLIC_REALTIME_URL', 'http://127.0.0.1:4238')
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
  const sockets: string[] = []
  vi.stubGlobal('WebSocket', class {
    constructor(url: string) { sockets.push(url) }
    close() {}
  })
  let approved = false
  vi.stubGlobal('fetch', async () => approved
    ? Response.json({ room: 'raffles#1', counts: {}, rooms: {}, online: {} })
    : new Response(null, { status: 401 }))

  const { startNet } = await import('./client')
  const stop = startNet()
  try {
    await vi.advanceTimersByTimeAsync(30_000)
    expect(sockets).toHaveLength(0)
    approved = true
    await vi.advanceTimersByTimeAsync(30_000)
    expect(sockets).toHaveLength(1)
    expect(useNet.getState().room).toBe('raffles#1')
  } finally {
    stop()
  }
})
