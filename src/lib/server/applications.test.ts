import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApplicationRow } from './supabaseAdmin'

// REJECT must not overwrite a decision another reviewer made after this one read the application
// (security audit 2026-11-24, g04).

type Row = Record<string, unknown>
const table: Row[] = []
let failNext = false

// The slice of the Supabase query builder applications.ts uses, over an in-memory applications table.
function from() {
  const filters: ((r: Row) => boolean)[] = []
  let patch: Row | null = null
  const q = {
    select: () => q,
    update: (values: Row) => ((patch = values), q),
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
    in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), q),
    maybeSingle: () => q,
    then: (done: (r: { data: Row[] | null; error: { message: string } | null }) => void) => {
      if (failNext) {
        failNext = false
        return done({ data: null, error: { message: 'connection reset' } })
      }
      const hit = table.filter((r) => filters.every((f) => f(r)))
      if (patch) for (const r of hit) Object.assign(r, patch)
      done({ data: hit.map((r) => ({ ...r })), error: null })
    },
  }
  return q
}

vi.mock('server-only', () => ({}))
vi.mock('./supabaseAdmin', () => ({ admin: () => ({ from }), setting: async (_: string, d: unknown) => d }))
vi.mock('./email/send', () => ({ sendTemplate: async () => ({ skipped: true }) }))

const { rejectAndRefund } = await import('./applications')

const app = (over: Partial<ApplicationRow> = {}): ApplicationRow => ({
  id: 'app-1',
  user_id: 'user-1',
  email: 'a@check.test',
  why: 'why',
  profile: {},
  status: 'under_review',
  payment_id: null,
  checkout_id: null,
  refund_id: null,
  amount: null,
  currency: null,
  reviewer: null,
  reason: null,
  paid_at: null,
  decided_at: null,
  created_at: '2026-11-24T00:00:00Z',
  ...over,
})

describe('rejectAndRefund (free application)', () => {
  beforeEach(() => {
    table.length = 0
  })

  it('rejects an application still in review', async () => {
    table.push({ ...app() })
    expect(await rejectAndRefund(app(), 'Not a fit', 'reviewer-b')).toMatchObject({ ok: true, status: 'rejected' })
    expect(table[0]).toMatchObject({ status: 'rejected', reason: 'Not a fit', reviewer: 'reviewer-b' })
  })

  it('leaves an application another reviewer accepted after it was read', async () => {
    // reviewer B read it under review; reviewer A's ACCEPT committed before B's REJECT is written
    table.push({ ...app(), status: 'approved', reviewer: 'reviewer-a', reason: null })
    expect(await rejectAndRefund(app(), 'Concurrent decision', 'reviewer-b')).toMatchObject({ ok: false, status: 'conflict' })
    expect(table[0]).toMatchObject({ status: 'approved', reviewer: 'reviewer-a', reason: null })
  })
})

describe('rejectAndRefund when the database write fails', () => {
  it('reports an error, not another reviewer’s decision', async () => {
    failNext = true
    table.length = 0
    table.push({ ...app() })
    expect(await rejectAndRefund(app(), 'Not a fit', 'reviewer-b')).toMatchObject({ ok: false, status: 'error' })
  })
})
