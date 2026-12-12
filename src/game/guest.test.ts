import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({}) }))
vi.mock('./people/directory', () => ({}))
vi.mock('./onboarding', () => ({}))
vi.mock('./store', () => ({}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.doUnmock('@/lib/supabase')
  vi.resetModules()
})

const example = parseEnv(readFileSync('.env.example', 'utf8'))
it.each([
  { url: '', key: '', search: '', guest: true },
  { url: example.SUPABASE_URL, key: example.SUPABASE_PUBLISHABLE_KEY, search: '', guest: true },
  { url: '', key: '', search: '&gatepreview', guest: false },
  { url: 'http://localhost:54321', key: 'test', search: '', guest: false },
])('offers accounts only with a backend or explicit preview ($url $search)', async ({ url, key, search, guest }) => {
  vi.stubEnv('SUPABASE_URL', url)
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', key)
  vi.doMock('@/lib/supabase', () => import('../lib/supabase'))
  vi.stubGlobal('window', { location: { search: '?invite=SGP-4K7Q9M' + search } })
  const { guestOnly, useAccess } = await import('./access')
  expect(guestOnly).toBe(guest)
  expect(useAccess.getState().linkCode).toBe(guest ? null : 'SGP-4K7Q9M')
})
