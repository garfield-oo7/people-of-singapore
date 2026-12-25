import { create } from 'zustand'
import { supabase, type ProfileRow } from '@/lib/supabase'
import { PEOPLE as SAMPLES, profileRowLook, type Profile } from './profiles'
import type { Status } from '../status'
import { getDistrict } from '../districts/active'
import { sceneDistrict } from '../districts/registry'
import { avatarModelFiles, lookFromCharacter } from '../characters/look'

// Who lives in the district: real approved profiles from Supabase + the
// sample cast (retired automatically once the real community is big enough).

const RETIRE_SAMPLES_AT = 8

type Directory = {
  real: Profile[]
  /** The signed-in player's own row (any status). */
  me: ProfileRow | null
  userId: string | null
  email: string | null
  /** 'setup' = the profiles table doesn't exist yet. */
  error: 'setup' | 'network' | null
  loaded: boolean
}

export const useDirectory = create<Directory>(() => ({ real: [], me: null, userId: null, email: null, error: null, loaded: false }))

export function rowToProfile(r: ProfileRow, slot: [number, number, number]): Profile {
  return {
    id: r.id,
    name: r.name.toUpperCase(),
    role: r.role,
    company: r.company ?? '',
    location: r.location,
    building: r.building ?? undefined,
    previously: r.previously ?? undefined,
    openToWork: r.open_to_work,
    skills: r.skills ?? [],
    links: { portfolio: r.portfolio ?? undefined, linkedin: r.linkedin ?? undefined, x: r.x ?? undefined },
    character: r.character,
    look: profileRowLook(r),
    spot: { x: slot[0], z: slot[1], face: slot[2] },
    status: rowStatus(r),
  }
}

/** A profile row's status (note_* columns), or nothing. Expiry is checked where it's shown. */
export function rowStatus(r: ProfileRow): Status | undefined {
  if (!r.note_text && !r.note_emoji) return undefined
  return { text: r.note_text ?? '', emoji: r.note_emoji ?? '', expiresAt: r.note_expires_at ? Date.parse(r.note_expires_at) : null }
}

type Placed = { id: string; location: string; spot: string; visiting?: Profile['visiting'] }
const samplePlaces = (): Placed[] => SAMPLES.map((p) => ({ id: p.id, location: p.location, visiting: p.visiting, spot: p.hangout }))

/**
 * Deterministic placement: everyone at a spot gets the next free slot, the sample cast first, then members
 * oldest first; overflow fans out around it.
 */
function place(rows: ProfileRow[]) {
  const bySpot = new Map<string, Placed[]>()
  for (const r of [...samplePlaces(), ...[...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))]) {
    // spots belong to the district the person appears in; unknown → that district's first spot
    const spots = getDistrict(sceneDistrict(r)).spots
    const id = r.spot in spots ? r.spot : Object.keys(spots)[0]
    const key = `${sceneDistrict(r)}|${id}`
    const list = bySpot.get(key)
    const person = { id: r.id, location: r.location, spot: id }
    if (list) list.push(person)
    else bySpot.set(key, [person])
  }
  const out = new Map<string, [number, number, number]>()
  for (const [key, list] of bySpot) {
    const [district, id] = key.split('|')
    const slots = getDistrict(district as Parameters<typeof getDistrict>[0]).spots[id].slots
    list.forEach((r, i) => {
      if (i < slots.length) return out.set(r.id, slots[i])
      const [x, z, f] = slots[i % slots.length]
      const a = (i - slots.length) * 2.4
      out.set(r.id, [x + Math.cos(a) * 1.3, z + Math.sin(a) * 1.3, f])
    })
  }
  return out
}

let sampleCast: Profile[] | null = null
/** The sample cast at their slots (placed once: they come first, so members never move them). */
function samples() {
  if (sampleCast) return sampleCast
  const slots = place([])
  return (sampleCast = SAMPLES.map(({ hangout: _, ...p }) => {
    const [x, z, face] = slots.get(p.id)!
    return { ...p, spot: { x, z, face }, sample: true }
  }))
}

/** Everyone you can meet in the district (never includes you). */
export function getPeople(): Profile[] {
  const { real } = useDirectory.getState()
  return hasSamples() ? [...samples(), ...real] : real
}

export function usePeople(): Profile[] {
  useDirectory((s) => s.real)
  return getPeople()
}

export function residentModelFiles(district: ReturnType<typeof sceneDistrict>): Set<string> {
  const { real } = useDirectory.getState()
  // Preloading needs the cast and their districts. Placement needs the registered district layouts.
  const cast = hasSamples() ? [...SAMPLES, ...real] : real
  return new Set(cast.filter((p) => sceneDistrict(p) === district).flatMap((p) => avatarModelFiles(p.look ?? lookFromCharacter(p.character))))
}

export const hasSamples = () => useDirectory.getState().real.length < RETIRE_SAMPLES_AT

/**
 * Reads can land out of order. A read is stale when it started before your last write (`fence`), or when a newer
 * read has already set the directory (`shown`). A failed read moves neither: an older read that still succeeds is
 * better than the error, unless a write came between them.
 */
let started = 0
let shown = 0
let fence = 0
let sessionVersion = 0

export const directorySessionVersion = () => sessionVersion

/** Publish the new owner before waiting on a profile read. A failed read may keep a profile only for its owner. */
export function setDirectorySession(user: { id: string; email?: string } | null) {
  const userId = user?.id ?? null
  const email = user?.email ?? null
  const current = useDirectory.getState()
  if (current.userId === userId) {
    if (current.email !== email) useDirectory.setState({ email })
    return
  }
  sessionVersion++
  useDirectory.setState({ userId, email, me: null, loaded: false, error: null, real: current.real.filter((p) => p.id !== userId) })
}

const missingTable = (code: string) => code === 'PGRST205' || code === '42P01'
const sessionUser = async () => (await supabase!.auth.getSession()).data.session?.user ?? null

/**
 * Read everyone again. Each call makes its own request, so the read after a save never shares one that started
 * before it. After a write, pass `afterWrite`: every read that started before it is dropped, even if this one fails,
 * because it would bring back what you just changed. A read that lands after you signed in or out is dropped too:
 * it would show someone else's row as yours.
 */
export async function refreshDirectory({ afterWrite = false, initialUserId }: { afterWrite?: boolean; initialUserId?: string } = {}) {
  if (!supabase) return useDirectory.setState({ loaded: true, error: 'setup' })
  const seq = ++started
  if (afterWrite) fence = seq
  const before = sessionVersion
  const { data: { session } } = await supabase.auth.getSession()
  const user = session?.user ?? null
  if (initialUserId !== undefined && initialUserId !== user?.id) return
  if (before !== sessionVersion && (initialUserId !== undefined || useDirectory.getState().userId !== (user?.id ?? null))) return
  setDirectorySession(user)
  const owner = sessionVersion
  const stale = (id: string | undefined) => id !== user?.id || owner !== sessionVersion || seq < fence || seq < shown
  const profiles = supabase.from('profiles')
  const read = () => {
    const query = profiles.select('*')
    return initialUserId && session
      ? query.setHeader('Authorization', `Bearer ${session.access_token}`).retry(false)
      : query
  }
  let result = await read()
  if (stale((await sessionUser())?.id)) return
  if (user && initialUserId === user.id && result.error && !missingTable(result.error.code) &&
      (result.status === 0 || result.status === 408 || result.status === 429 || result.status >= 500 || result.error.code === 'XX000')) {
    result = await read()
    if (stale((await sessionUser())?.id)) return
  }
  const { data, error } = result
  if (error) {
    const setup = missingTable(error.code)
    if (setup) console.info('[directory] profiles table not found — run supabase/migrations/20261003193000_profiles.sql')
    return useDirectory.setState({ loaded: true, error: setup ? 'setup' : 'network' })
  }
  shown = seq
  const rows = (data ?? []) as ProfileRow[]
  const approved = rows.filter((r) => r.status === 'approved')
  const me = user ? (rows.find((r) => r.id === user.id) ?? null) : null
  const slots = place(me && !approved.some((r) => r.id === me.id) ? [...approved, me] : approved)
  useDirectory.setState({
    real: approved.filter((r) => r.id !== user?.id).map((r) => rowToProfile(r, slots.get(r.id)!)),
    me,
    userId: user?.id ?? null,
    email: user?.email ?? null,
    error: null,
    loaded: true,
  })
}

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  ;(window as unknown as { __dir?: typeof useDirectory }).__dir = useDirectory
}
