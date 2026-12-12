import { afterEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  from: vi.fn(() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: { value: { amount: 800, currency: 'SGD' } } }),
      }),
    }),
  })),
}))

vi.mock('@/lib/supabase', () => ({ supabase: db }))
vi.mock('./people/directory', () => ({}))
vi.mock('./onboarding', () => ({}))
vi.mock('./store', () => ({}))

afterEach(() => {
  vi.doUnmock('../lib/apply')
  vi.unstubAllGlobals()
})

it.each([true, false])('looks up the application fee only on the paid path (free = %s)', async (free) => {
  vi.resetModules()
  db.from.mockClear()
  vi.stubGlobal('window', { location: { search: '' } })
  vi.doMock('../lib/apply', () => ({ APPLICATIONS_FREE: free }))
  const { useAccess } = await import('./access')
  expect(db.from).toHaveBeenCalledTimes(free ? 0 : 1)
  if (!free) {
    expect(db.from).toHaveBeenCalledWith('app_settings')
    expect(useAccess.getState().fee).toBe('SGD 8')
  }
})
