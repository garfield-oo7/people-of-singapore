import { beforeEach, describe, expect, it, vi } from 'vitest'

// A Supabase stand-in whose reads and writes wait until the test answers them, so the test picks the order they land in.
const db = vi.hoisted(() => {
  type Pending = { resolve: (v: { data?: unknown; error: unknown }) => void }
  const state = {
    user: null as { id: string; email: string } | null,
    reads: [] as Pending[],
    writes: [] as (Pending & { body: Record<string, unknown> })[],
  }
  const wait = <T,>(push: (p: Pending) => void) => new Promise<T>((resolve) => push({ resolve: resolve as Pending['resolve'] }))
  const client = {
    auth: { getSession: async () => ({ data: { session: state.user ? { user: state.user, access_token: state.user.id } : null } }) },
    from: () => ({
      select: () => Object.assign(wait((p) => state.reads.push(p)), { setHeader() { return this }, retry() { return this } }),
      update: (body: Record<string, unknown>) => ({ eq: () => wait((p) => state.writes.push({ ...p, body })) }),
    }),
  }
  return { state, client }
})

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
vi.mock('@/lib/supabase', () => ({ supabase: db.client }))
import '../districts'
import { getDistrict, registerDistrict } from '../districts/active'
import { getPeople, refreshDirectory, setDirectorySession, useDirectory } from './directory'
import { useMyStatus } from '../status'

const ME = { id: '00000000-0000-4000-8000-0000000000ee', email: 'me@test' }
const OTHER = { id: '00000000-0000-4000-8000-0000000000ff', email: 'other@test' }
const row = (id: string, goal: string | null) => ({
  id,
  name: 'Wei Ling',
  role: 'Designer',
  company: null,
  location: 'Raffles Place',
  building: null,
  previously: null,
  open_to_work: false,
  skills: [],
  portfolio: null,
  linkedin: null,
  x: null,
  character: 'designer',
  spot: 'junction',
  status: 'approved',
  note_text: goal,
  note_emoji: null,
  note_expires_at: null,
  created_at: '2026-11-01T00:00:00Z',
})

/** let every awaited step that can run, run */
const settle = () => new Promise((r) => setTimeout(r, 0))
const answer = async (i: number, rows: unknown[] | null, error: unknown = null) => {
  db.state.reads[i].resolve({ data: rows, error })
  await settle()
}
const GOAL = 'Looking for a padel partner'

beforeEach(async () => {
  db.state.user = ME
  db.state.reads = []
  db.state.writes = []
  useDirectory.setState({ real: [], me: null, userId: null, email: null, error: null, loaded: false })
  useMyStatus.setState({ status: null, confirmed: null, draft: null, saving: false })
  // you arrive with no goal
  const first = refreshDirectory()
  await settle()
  await answer(0, [row(ME.id, null)])
  await first
  expect(useDirectory.getState().me?.note_text).toBeNull()
})

/** Open Find (its read is held), then save a goal: the PATCH and the read after it both land. */
async function saveWhileFindReads() {
  const find = refreshDirectory()
  await settle()
  const saved = useMyStatus.getState().save({ text: GOAL, emoji: '', expiresAt: null })
  await settle()
  db.state.writes[0].resolve({ error: null })
  await settle()
  return { find, saved }
}

describe('directory placement', () => {
  const cornerId = 'raffles-market-corner'
  const corner = (id: string) => ({ ...row(id, null), spot: cornerId })
  const pose = ([x, z, face]: number[]) => ({ x, z, face })

  async function publish(rows: ReturnType<typeof row>[]) {
    const index = db.state.reads.length
    const read = refreshDirectory()
    await settle()
    await answer(index, rows)
    await read
    return useDirectory.getState().real
  }

  it('places the oldest first, keeps ties in input order and cycles overflow without changing rows or slots', async () => {
    const rows = Array.from({ length: 127 }, (_, i) => corner(String(127 - i)))
    rows.push({ ...corner('oldest'), created_at: '2026-10-01T00:00:00Z' })
    const slots = getDistrict('raffles').spots[cornerId].slots
    const before = structuredClone({ rows, slots })
    const people = await publish(rows)
    expect({ rows, slots }).toEqual(before)
    expect(people.map(p => p.id)).toEqual(rows.map(r => r.id))
    expect(people.at(-1)?.spot).toEqual(pose(slots[0]))
    expect(people[0].spot).toEqual(pose(slots[1]))
    people.slice(1, -1).forEach((person, i) => {
      const [x, z, face] = slots[i % 2]
      expect(person.spot).toEqual({ x: x + 1.3 * Math.cos(i * 2.4), z: z + 1.3 * Math.sin(i * 2.4), face })
    })
  })

  it('keeps the sample station slot when the eighth member hides the cast', async () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ ...row(String(i), null), spot: 'raffles-station' }))
    const slots = getDistrict('raffles').spots['raffles-station'].slots
    const seven = await publish(rows.slice(0, 7))
    expect(getPeople().some(p => p.sample)).toBe(true)
    expect(seven[0].spot).toEqual(pose(slots[1]))
    const eight = await publish(rows)
    expect(getPeople()).toEqual(eight)
    expect(eight.slice(0, 7)).toEqual(seven)
  })

  it('counts duplicate IDs in both groups and uses the last group placement for both rows', async () => {
    const lobby = { ...corner('repeat'), spot: 'raffles-market-lobbies' }
    const people = await publish([corner('first'), lobby, corner('repeat'), corner('last')])
    const spots = getDistrict('raffles').spots
    const [x, z, face] = spots[cornerId].slots[0]
    const repeated = pose(spots[lobby.spot].slots[0])
    expect(people.map(p => p.spot)).toEqual([{ x, z, face }, repeated, repeated, { x: x + 1.3, z, face }])
  })

  it('resolves unknown spots in the current district even when the first key also exists elsewhere', async () => {
    const sentosa = getDistrict('sentosa')
    registerDistrict({
      ...sentosa,
      spots: { [cornerId]: { label: 'Beach', blurb: '', slots: [[20, 30, 1], [21, 31, 2]] }, ...sentosa.spots },
    })
    try {
      const visitor = { ...corner('visitor'), location: 'Sentosa' }
      const people = await publish([corner('local'), { ...visitor, id: 'lost', spot: 'unknown' }, visitor])
      expect(people.map(p => p.spot)).toEqual([
        pose(getDistrict('raffles').spots[cornerId].slots[0]), { x: 20, z: 30, face: 1 }, { x: 21, z: 31, face: 2 },
      ])
    } finally {
      registerDistrict(sentosa)
    }
  })

  it('reserves a slot for the pending owner and publishes only approved peers', async () => {
    const owner = { ...corner(ME.id), status: 'pending', created_at: '2026-10-01T00:00:00Z' }
    const peer = corner('peer')
    const people = await publish([owner, { ...corner('other'), status: 'pending' }, peer])
    expect(useDirectory.getState().me).toEqual(owner)
    expect(people.map(p => p.id)).toEqual([peer.id])
    expect(people[0].spot).toEqual(pose(getDistrict('raffles').spots[peer.spot].slots[1]))
    expect(await publish([{ ...owner, status: 'approved' }, peer])).toEqual(people)
  })
})

describe('a directory read that lands late', () => {
  it('does not bring back the old goal after a save', async () => {
    const { find, saved } = await saveWhileFindReads()
    await answer(2, [row(ME.id, GOAL)]) // the read after the save
    expect(await saved).toEqual({ ok: true })
    await answer(1, [row(ME.id, null)]) // Find's read, from before the save, lands last
    await find
    expect(useDirectory.getState().me?.note_text).toBe(GOAL)
    expect(useMyStatus.getState().status?.text).toBe(GOAL)
    expect(useMyStatus.getState().confirmed?.text).toBe(GOAL)
  })

  it('does not bring back the old goal when the read after the save fails', async () => {
    const { find, saved } = await saveWhileFindReads()
    await answer(2, null, { code: '08006', message: 'network' })
    expect(await saved).toEqual({ ok: true })
    await answer(1, [row(ME.id, null)])
    await find
    expect(useMyStatus.getState().status?.text).toBe(GOAL)
    expect(useMyStatus.getState().confirmed?.text).toBe(GOAL)
  })

  it('is dropped when a read started after it has landed', async () => {
    const older = refreshDirectory()
    await settle()
    const newer = refreshDirectory()
    await settle()
    await answer(2, [row(ME.id, 'newer')])
    await answer(1, [row(ME.id, 'older')])
    await Promise.all([older, newer])
    expect(useDirectory.getState().me?.note_text).toBe('newer')
  })

  it('still loads you when a newer read fails before an older one lands', async () => {
    const older = refreshDirectory()
    await settle()
    const newer = refreshDirectory()
    await settle()
    await answer(2, null, { code: '08006', message: 'network' })
    await answer(1, [row(ME.id, 'mine')])
    await Promise.all([older, newer])
    expect(useDirectory.getState().me?.id).toBe(ME.id)
    expect(useDirectory.getState().error).toBeNull()
  })

  it('is dropped when you signed in as someone else while it was out', async () => {
    const before = refreshDirectory()
    await settle()
    db.state.user = OTHER
    await answer(1, [row(ME.id, 'mine'), row(OTHER.id, null)])
    await before
    expect(useDirectory.getState().userId).toBe(ME.id)
    expect(useDirectory.getState().me?.note_text).toBeNull()
  })

  it('clears the previous profile while the new account loads and if its read fails', async () => {
    db.state.user = OTHER
    const next = refreshDirectory()
    await settle()
    expect(useDirectory.getState()).toMatchObject({ userId: OTHER.id, me: null, email: OTHER.email, loaded: false })
    await answer(1, null, { code: '08006', message: 'network' })
    await next
    expect(useDirectory.getState()).toMatchObject({ userId: OTHER.id, me: null, error: 'network', loaded: true })
  })

  it('ignores an old profile response after switching away and back', async () => {
    const firstSession = refreshDirectory()
    await settle()
    db.state.user = OTHER
    setDirectorySession(OTHER)
    db.state.user = ME
    setDirectorySession(ME)
    await answer(1, [row(ME.id, 'from an earlier session')])
    await firstSession
    expect(useDirectory.getState()).toMatchObject({ userId: ME.id, me: null })
  })

  it('is dropped when you signed out while it was out', async () => {
    const before = refreshDirectory()
    await settle()
    db.state.user = null
    const out = refreshDirectory() // signOut() reads again
    await settle()
    await answer(2, [])
    await answer(1, [row(ME.id, 'mine')])
    await Promise.all([before, out])
    expect(useDirectory.getState().me).toBeNull()
    expect(useDirectory.getState().userId).toBeNull()
  })
})

describe('restoring a member', () => {
  it('drops a pending boot retry after switching away and back to the original account', async () => {
    const boot = refreshDirectory({ initialUserId: ME.id })
    await settle()
    await answer(1, null, { code: 'XX000' })
    expect(db.state.reads).toHaveLength(3)
    db.state.user = OTHER
    setDirectorySession(OTHER)
    db.state.user = ME
    setDirectorySession(ME)
    const current = useDirectory.getState()
    await answer(2, [row(ME.id, 'earlier session')])
    await boot
    expect(useDirectory.getState()).toBe(current)
  })

  it('does not retry a failed initial read after the account changes', async () => {
    const boot = refreshDirectory({ initialUserId: ME.id })
    await settle()
    db.state.user = OTHER
    await answer(1, null, { code: 'XX000' })
    await boot
    expect(db.state.reads).toHaveLength(2) // the fixture's starting read and the failed read
  })

  it('drops an in-flight boot retry when a later write starts its refresh', async () => {
    const boot = refreshDirectory({ initialUserId: ME.id })
    await settle()
    await answer(1, null, { code: 'XX000' })
    const saved = refreshDirectory({ afterWrite: true })
    await settle()
    await answer(2, [row(ME.id, 'before the write')])
    await boot
    expect(useDirectory.getState().me?.note_text).toBeNull()
    await answer(3, [row(ME.id, GOAL)])
    await saved
    expect(useDirectory.getState().me?.note_text).toBe(GOAL)
  })
})

describe('your goal is confirmed', () => {
  it('only once the server takes it', async () => {
    const saved = useMyStatus.getState().save({ text: GOAL, emoji: '', expiresAt: null })
    await settle()
    expect(useMyStatus.getState().status?.text).toBe(GOAL) // shown straight away
    expect(useMyStatus.getState().confirmed).toBeNull()
    db.state.writes[0].resolve({ error: { code: '42501', message: 'denied' } })
    expect((await saved).ok).toBe(false)
    expect(useMyStatus.getState().status).toBeNull()
    expect(useMyStatus.getState().confirmed).toBeNull()
  })

  it('only for the member who saved it: signed out while it saved, it is not yours', async () => {
    const saved = useMyStatus.getState().save({ text: GOAL, emoji: '', expiresAt: null })
    await settle()
    db.state.user = null
    const out = refreshDirectory() // signOut() reads again
    await settle()
    await answer(1, [])
    await out
    db.state.writes[0].resolve({ error: null })
    await settle()
    await answer(2, []) // the read after the save
    expect((await saved).ok).toBe(true)
    expect(useDirectory.getState().me).toBeNull()
    expect(useMyStatus.getState().status).toBeNull()
    expect(useMyStatus.getState().confirmed).toBeNull()
  })
})

it('picks up the latest goal on the next refresh after a failed save', async () => {
  const newerGoal = 'A goal saved from another device'
  const saved = useMyStatus.getState().save({ text: GOAL, emoji: '', expiresAt: null })
  await settle()
  const duringSave = refreshDirectory()
  await settle()
  await answer(1, [row(ME.id, newerGoal)])
  await duringSave
  expect(useMyStatus.getState().status?.text).toBe(GOAL)
  db.state.writes[0].resolve({ error: { code: '08006', message: 'network' } })
  expect((await saved).ok).toBe(false)
  const nextPoll = refreshDirectory()
  await settle()
  await answer(2, [row(ME.id, newerGoal)])
  await nextPoll
  expect(useDirectory.getState().me?.note_text).toBe(newerGoal)
  expect(useMyStatus.getState().status?.text).toBe(newerGoal)
  expect(useMyStatus.getState().confirmed?.text).toBe(newerGoal)
})

it('picks up the latest goal for the new account after an old save fails', async () => {
  const first = refreshDirectory()
  await settle()
  await answer(1, [row(ME.id, 'Prior account goal')])
  await first
  const saved = useMyStatus.getState().save({ text: GOAL, emoji: '', expiresAt: null })
  await settle()
  db.state.user = OTHER
  setDirectorySession(OTHER)
  const duringSave = refreshDirectory()
  await settle()
  await answer(2, [row(OTHER.id, 'Current account goal')])
  await duringSave
  db.state.writes[0].resolve({ error: { code: '08006', message: 'network' } })
  expect((await saved).ok).toBe(false)
  const nextPoll = refreshDirectory()
  await settle()
  await answer(3, [row(OTHER.id, 'Current account goal')])
  await nextPoll
  expect(useDirectory.getState().me?.id).toBe(OTHER.id)
  expect(useMyStatus.getState().status?.text).toBe('Current account goal')
  expect(useMyStatus.getState().confirmed?.text).toBe('Current account goal')
})

it('reconciles a remote overwrite published by the successful save follow-up', async () => {
  const otherDevice = 'The other device saved last'
  const saved = useMyStatus.getState().save({ text: GOAL, emoji: '', expiresAt: null })
  await settle()
  db.state.writes[0].resolve({ error: null })
  await settle()
  await answer(1, [row(ME.id, otherDevice)])
  expect(await saved).toEqual({ ok: true })
  const next = refreshDirectory()
  await settle()
  await answer(2, [row(ME.id, otherDevice)])
  await next
  expect(useDirectory.getState().me?.note_text).toBe(otherDevice)
  expect(useMyStatus.getState().status?.text).toBe(otherDevice)
  expect(useMyStatus.getState().confirmed?.text).toBe(otherDevice)
})
