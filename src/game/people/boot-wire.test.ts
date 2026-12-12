import { expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
const state = vi.hoisted(() => ({
  requests: [] as string[],
  headers: [] as (string | null)[],
  user: 'member',
  onRequest: undefined as (() => void) | undefined,
}))
const client = createClient('http://127.0.0.1:43180', 'local-review-key', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: async (url, init) => {
    state.requests.push(new URL(url instanceof Request ? url.url : url).pathname)
    state.headers.push(new Headers(init?.headers).get('Authorization'))
    state.onRequest?.()
    return Response.json({ code: 'PGRST001', message: 'transient' }, { status: 503, headers: { 'Retry-After': '0' } })
  }},
})
vi.spyOn(client.auth, 'getSession').mockImplementation(async () => ({ data: { session: { user: { id: state.user }, access_token: state.user } }, error: null } as never))
vi.mock('@/lib/supabase', () => ({ get supabase() { return client } }))
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))

it('uses one app retry and two HTTP requests when the transport keeps returning 503', async () => {
  vi.useFakeTimers()
  try {
    const { refreshDirectory, useDirectory } = await import('./directory')
    const read = refreshDirectory({ initialUserId: 'member' })
    await vi.runAllTimersAsync()
    await read
    expect(useDirectory.getState().error).toBe('network')
    expect(state.headers).toEqual(['Bearer member', 'Bearer member'])
    expect(state.requests).toEqual(Array(2).fill('/rest/v1/profiles'))
  } finally {
    vi.useRealTimers()
  }
})

it('ends a failed boot request when the account switches', async () => {
  vi.useFakeTimers()
  try {
    const { refreshDirectory, setDirectorySession, useDirectory } = await import('./directory')
    state.headers.length = 0
    state.onRequest = () => {
      state.user = 'second'
      setDirectorySession({ id: 'second' })
    }
    const read = refreshDirectory({ initialUserId: 'member' })
    await vi.runAllTimersAsync()
    await read
    expect(state.headers).toEqual(['Bearer member'])
    expect(useDirectory.getState()).toMatchObject({ userId: 'second', error: null, loaded: false })
  } finally {
    vi.useRealTimers()
  }
})
