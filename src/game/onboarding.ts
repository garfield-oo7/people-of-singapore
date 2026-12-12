import { create } from 'zustand'
import { supabase } from '@/lib/supabase'
import { DEFAULT_CHARACTER, genderOf, type Gender } from './characters/roster'
import { directorySessionVersion, refreshDirectory, useDirectory } from './people/directory'
import { getDistrict } from './districts/active'
import { homeDistrict, placeName } from './districts/registry'
import { APPLICATIONS_FREE } from '@/lib/apply'
import { isLook, type TailoredLook } from './characters/look'
import { goalFrom } from './status'

// "Become visible" — character-creation style onboarding (CLAUDE.md §1).
// The draft lives in localStorage so a reload or the sign-in never loses it.

export type Draft = {
  /** Collected right after the gate; the sign-in code only goes out once entry is granted. */
  email: string
  /** Pay path, optional: so a reviewer can reach you. Stays on the application (applicant + reviewers only). */
  whatsapp: string
  character: string
  look?: TailoredLook | null
  /** Preferred body — kept when switching between styles. */
  gender: Gender
  name: string
  role: string
  company: string
  building: string
  previously: string
  skills: string
  openToWork: boolean
  portfolio: string
  linkedin: string
  x: string
  location: string
  /** Joining only (invite and apply): the optional goal, "what are you looking for?". Members change theirs with N. */
  goalText: string
  /** Spot id within the district they appear in. Not asked any more: kept when still valid, else picked at random. */
  spot: string
  /** Set when we're waiting on the emailed code — submit as soon as the session arrives. */
  pendingSubmit: boolean
  /** Invite path: the code to redeem once the session arrives (CLAUDE.md 5D-B). */
  pendingInvite: string
  /** Pay path — the application's one question, WHY HERE? (CLAUDE.md 5E). Only the applicant + reviewers see it. */
  appWhy: string
  /** Pay path: save the application as soon as the session arrives. */
  pendingApply: boolean
  /** The email the sign-in code went to (lower case): a pending action finishes only for that account. */
  pendingFor: string
}

export const STEPS = ['PICK YOUR LOOK', 'WHO ARE YOU?', 'WHAT ARE YOU BUILDING?', 'WHERE CAN PEOPLE FIND YOU?', 'WHERE DO YOU HANG OUT?', 'GO LIVE'] as const

/** The numbered steps, by key. Which ones you get depends on how you're getting in. */
export type StepKey = 'email' | 'look' | 'who' | 'goal' | 'building' | 'links' | 'hangout' | 'golive' | 'why' | 'pay'
export const STEP_TITLE: Record<StepKey, string> = {
  email: 'WHERE DO WE REACH YOU?',
  look: 'PICK YOUR LOOK',
  who: 'WHO ARE YOU?',
  goal: 'WHAT ARE YOU LOOKING FOR?',
  building: 'WHAT ARE YOU BUILDING?',
  links: 'WHERE CAN PEOPLE FIND YOU?',
  hangout: 'WHERE DO YOU HANG OUT?',
  golive: 'GO LIVE',
  why: 'WHY DO YOU WANT TO BE IN THIS CITY OF FOUNDERS, DESIGNERS AND BUILDERS?',
  pay: 'SEND YOUR APPLICATION',
}
/** The application: one question now — WHY HERE? — after the profile (CLAUDE.md 5E). */
export const QUESTION_STEPS: StepKey[] = ['why']
export const ANSWER_MIN = 20
export const ANSWER_MAX = 400
const PROFILE_STEPS: StepKey[] = ['look', 'who', 'building', 'links', 'hangout']
/** Joining asks for your goal after who you are, as the live cities do. Members set theirs with N, not here. */
const JOIN_STEPS: StepKey[] = ['look', 'who', 'goal', 'building', 'links', 'hangout']
/** Members editing (no gate) · invite (instant) · pay (reviewed: profile + four questions). */
export function stepsFor(path: 'invite' | 'pay' | null): StepKey[] {
  if (path === 'invite') return ['email', ...JOIN_STEPS, 'golive']
  // the application is sent from its last question; the fee step only exists while it's paid (src/lib/apply.ts)
  if (path === 'pay') return ['email', ...JOIN_STEPS, ...QUESTION_STEPS, ...(APPLICATIONS_FREE ? [] : (['pay'] as StepKey[]))]
  return [...PROFILE_STEPS, 'golive']
}

const KEY = 'dob.draft'

const EMPTY: Draft = {
  email: '',
  whatsapp: '',
  character: DEFAULT_CHARACTER,
  gender: 'f',
  name: '',
  role: '',
  company: '',
  building: '',
  previously: '',
  skills: '',
  openToWork: false,
  portfolio: '',
  linkedin: '',
  x: '',
  location: 'Raffles Place',
  goalText: '',
  spot: '',
  pendingSubmit: false,
  pendingInvite: '',
  appWhy: '',
  pendingApply: false,
  pendingFor: '',
}

function load(): Draft {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...EMPTY, ...JSON.parse(raw) }
  } catch {
    // ignore — start fresh
  }
  return { ...EMPTY }
}

function save(d: Draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d))
  } catch {
    // non-critical
  }
}

type Onboarding = {
  step: number
  draft: Draft
  mail: 'idle' | 'sending' | 'sent' | 'error'
  saving: boolean
  error: string | null
  setStep: (n: number) => void
  patch: (p: Partial<Draft>) => void
  /** Pre-fill from the signed-in player's existing profile. */
  fromProfile: () => void
}

export const useOnboarding = create<Onboarding>((set, get) => ({
  step: 0,
  draft: typeof window === 'undefined' ? { ...EMPTY } : load(),
  mail: 'idle',
  saving: false,
  error: null,
  setStep: (step) => set({ step, error: null }),
  patch: (p) => {
    const draft = { ...get().draft, ...p }
    if (p.character && p.character !== get().draft.character && !('look' in p)) draft.look = null
    save(draft)
    set({ draft, error: null })
  },
  fromProfile: () => {
    const me = useDirectory.getState().me
    if (!me) return
    get().patch({
      character: me.character,
      look: isLook(me.look) && me.look.kind === 'tailored' ? me.look : null,
      gender: genderOf(me.character) ?? 'f',
      name: me.name,
      role: me.role,
      company: me.company ?? '',
      building: me.building ?? '',
      previously: me.previously ?? '',
      skills: (me.skills ?? []).join(', '),
      openToWork: me.open_to_work,
      portfolio: me.portfolio ?? '',
      linkedin: me.linkedin ?? '',
      x: me.x ?? '',
      location: me.location,
      spot: me.spot,
    })
  },
}))

// ---------------------------------------------------------------------------
// Input normalising — accept what people naturally paste
// ---------------------------------------------------------------------------

const INVALID = Symbol('invalid')
type Norm = string | null | typeof INVALID

export function normPortfolio(v: string): Norm {
  const t = v.trim()
  if (!t) return null
  const url = /^https?:\/\//i.test(t) ? t.replace(/^http:/i, 'https:') : `https://${t}`
  return /^https:\/\/[^\s/]+\.[^\s]+$/.test(url) && url.length <= 200 ? url : INVALID
}

export function normLinkedIn(v: string): Norm {
  const t = v.trim().replace(/\/+$/, '')
  if (!t) return null
  const m = t.match(/linkedin\.com\/(.+)$/i)
  if (m) return `https://www.linkedin.com/${m[1]}`
  if (/^[A-Za-z0-9-]{3,100}$/.test(t)) return `https://www.linkedin.com/in/${t}`
  return INVALID
}

export function normX(v: string): Norm {
  const t = v.trim().replace(/\/+$/, '')
  if (!t) return null
  const handle = t.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})$/i)?.[1] ?? t.replace(/^@/, '')
  return /^[A-Za-z0-9_]{1,15}$/.test(handle) ? `https://x.com/${handle}` : INVALID
}

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())

/**
 * A WhatsApp number as +<country><number>, '' when left empty, null when it can't be one.
 * A bare 8-digit mobile number (or 65 in front) is taken as Singaporean: "9123 4567" → "+6591234567".
 */
export function normWhatsapp(v: string): string | null {
  const t = v.replace(/[\s\-().]/g, '')
  if (!t) return ''
  if (/^[89]\d{7}$/.test(t)) return `+65${t}`
  if (/^65[89]\d{7}$/.test(t)) return `+${t}`
  if (/^\+[1-9]\d{7,14}$/.test(t)) return t
  return null
}

const short = (v: string, min: number) => v.trim().length < min

export function validateKey(key: StepKey, d: Draft): string | null {
  if (key === 'email' && !isEmail(d.email)) return 'That email doesn’t look right.'
  if (key === 'email' && normWhatsapp(d.whatsapp) === null) return 'That WhatsApp number doesn’t look right — try +65 9123 4567.'
  if (key === 'hangout' && placeName(d.location).trim().length < 2) return 'Tell us where you hang out.'
  if (key === 'why' && short(d.appWhy, ANSWER_MIN)) return `Tell us a little more — at least ${ANSWER_MIN} characters.`
  return validateStep(key === 'who' ? 1 : key === 'links' ? 3 : -1, d)
}

export function validateStep(step: number, d: Draft): string | null {
  if (step === 1) {
    if (d.name.trim().length < 2) return 'Add your name so people know who you are.'
    if (d.role.trim().length < 2) return 'Add your role — e.g. Product Designer.'
  }
  if (step === 3) {
    if (normPortfolio(d.portfolio) === INVALID) return 'That portfolio link doesn’t look like a URL.'
    if (normLinkedIn(d.linkedin) === INVALID) return 'Paste your LinkedIn URL or profile handle.'
    if (normX(d.x) === INVALID) return 'X handles are letters, numbers and _ (max 15).'
  }
  return null
}

const clean = (v: Norm) => (v === INVALID ? null : v)
const opt = (v: string, max: number) => v.trim().slice(0, max) || null

export function payload(d: Draft) {
  return {
    name: d.name.trim().slice(0, 40),
    role: d.role.trim().slice(0, 60),
    company: opt(d.company, 60),
    location: d.location,
    building: opt(d.building, 80),
    previously: opt(d.previously, 80),
    open_to_work: d.openToWork,
    skills: d.skills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6),
    portfolio: clean(normPortfolio(d.portfolio)),
    linkedin: clean(normLinkedIn(d.linkedin)),
    x: clean(normX(d.x)),
    character: d.character,
    spot: spotIn(d.location, d.spot),
  }
}

/**
 * What a join sends (invite and apply): the profile plus the signup goal. The goal rides in the profile snapshot as
 * note_text / note_emoji and goes live with it on approval or invite (migrations/20261125000100_goal.sql).
 * Profile edits use payload() alone, so saving another field never touches the goal.
 */
export function joinPayload(d: Draft) {
  return { ...payload(d), ...goalFrom(d.goalText) }
}

/** Where you stand in your neighbourhood: your spot if it's there, otherwise a random one (people spread out). */
export function spotIn(location: string, spot: string) {
  const ids = Object.keys(getDistrict(homeDistrict(location)).spots)
  return ids.includes(spot) ? spot : ids[Math.floor(Math.random() * ids.length)]
}

// ---------------------------------------------------------------------------
// Auth + save
// ---------------------------------------------------------------------------

/** Emails a sign-in code (src/lib/otp.ts); the CodeEntry box checks it. Creates the account if it's new. */
export async function sendEmailCode(email: string) {
  const ob = useOnboarding.getState()
  // each new code cancels the last: never send a second while one is on its way
  if (useOnboarding.getState().mail === 'sending') return
  if (!supabase) return useOnboarding.setState({ mail: 'error', error: 'Sign-in isn’t configured yet.' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return useOnboarding.setState({ error: 'That email doesn’t look right.' })
  ob.patch({ pendingSubmit: true, pendingFor: email.trim().toLowerCase() })
  useOnboarding.setState({ mail: 'sending', error: null })
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim() })
  if (error) useOnboarding.setState({ mail: 'error', error: error.message })
  else useOnboarding.setState({ mail: 'sent' })
}

export type PrivateNote = { owner: string; value: string }

export async function submitProfile(forEmail?: string, note?: PrivateNote): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Sign-in isn’t configured yet.' }
  const { userId, me } = useDirectory.getState()
  const owner = directorySessionVersion()
  const draft = useOnboarding.getState().draft
  const session = await sessionOf(forEmail)
  if (!session) return { ok: false, error: forEmail ? SWITCHED : 'Sign in first.' }
  if (session.user.id !== userId || owner !== directorySessionVersion()) return { ok: false, error: SWITCHED }
  useOnboarding.setState({ saving: true, error: null })
  const body = payload(draft)
  const look = isLook(draft.look) && draft.look.kind === 'tailored' ? draft.look : null
  const request = me
    ? supabase.from('profiles').update(look || me.look ? { ...body, look } : body).eq('id', userId)
    : supabase.from('profiles').insert({ id: userId, ...body })
  const { error } = await request.setHeader('Authorization', `Bearer ${session.access_token}`)
  if (owner !== directorySessionVersion()) return { ok: false, error: SWITCHED }
  if (!error && me && note && note.owner === userId) {
    const result = await supabase.from('member_settings')
      .upsert({ user_id: userId, philosophy: note.value.trim() || null })
      .setHeader('Authorization', `Bearer ${session.access_token}`)
    if (owner !== directorySessionVersion()) return { ok: false, error: SWITCHED }
    if (result.error) {
      const message = 'Profile updated. Your private note could not be saved. Try saving again.'
      useOnboarding.setState({ saving: false, error: message })
      return { ok: false, error: message }
    }
  }
  useOnboarding.setState({ saving: false })
  if (error) {
    const msg = error.code === 'PGRST205' ? 'The profiles table isn’t set up yet.' : error.message
    useOnboarding.setState({ error: msg })
    return { ok: false, error: msg }
  }
  useOnboarding.getState().patch({ pendingSubmit: false })
  await refreshDirectory({ afterWrite: true })
  if (owner !== directorySessionVersion()) return { ok: false, error: SWITCHED }
  return { ok: true }
}

/**
 * Invite path, after sign-in: re-check + use the code, publish the profile (approved,
 * no review) and receive your own codes — one transaction on the server.
 */
export async function redeemInvite(forEmail?: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Sign-in isn’t configured yet.' }
  const d = useOnboarding.getState().draft
  if (!d.pendingInvite) return { ok: false, error: 'No invite code to use.' }
  // the token that redeems is the one checked here, so the code lands on that account and no other
  const session = await sessionOf(forEmail)
  if (forEmail && !session) return { ok: false, error: SWITCHED }
  useOnboarding.setState({ saving: true, error: null })
  // through the server, so the welcome + "they joined" emails go out (src/app/api/invite/redeem)
  const token = session?.access_token
  const res = token
    ? ((await fetch('/api/invite/redeem', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: d.pendingInvite, profile: joinPayload(d) }),
      })
        .then((r) => r.json())
        .catch(() => null)) as { ok: boolean; state?: string; message?: string; code?: string } | null)
    : { ok: false, state: 'signed_out' }
  useOnboarding.setState({ saving: false })
  if (!res?.ok) {
    const msg = !res
      ? 'Couldn’t reach the server. Check your connection and try again.'
      : res.state === 'error'
        ? res.code === 'PGRST202'
          ? 'Invites aren’t set up on the server yet.'
          : (res.message ?? 'Something went wrong.')
        : res.state === 'signed_out'
          ? 'Your sign-in expired. Sign in again with a new code.'
          : res.state === 'used'
            ? 'That invite was used by someone else in the meantime.'
            : res.state === 'expired'
              ? 'That invite expired before you finished.'
              : res.state === 'own'
                ? 'You can’t use your own invite.'
                : res.state === 'hidden'
                  ? 'This account can’t join the city.'
                  : 'That invite isn’t valid any more.'
    useOnboarding.setState({ error: msg })
    return { ok: false, error: msg }
  }
  useOnboarding.getState().patch({ pendingSubmit: false, pendingInvite: '', pendingFor: '', whatsapp: '', appWhy: '' })
  await refreshDirectory({ afterWrite: true })
  return { ok: true }
}

/**
 * Pay path, after sign-in (the emailed code confirmed the email): save the profile + four
 * answers as an application. Nothing goes live and nothing is charged here (CLAUDE.md 5E-A).
 */
export async function submitApplication(forEmail?: string): Promise<{ ok: boolean; error?: string; status?: string }> {
  if (!supabase) return { ok: false, error: 'Sign-in isn’t configured yet.' }
  const owner = directorySessionVersion()
  if (forEmail && (!(await sessionOf(forEmail)) || owner !== directorySessionVersion())) return { ok: false, error: SWITCHED }
  const d = useOnboarding.getState().draft
  useOnboarding.setState({ saving: true, error: null })
  const answers = {
    why: d.appWhy.trim().slice(0, ANSWER_MAX),
    whatsapp: normWhatsapp(d.whatsapp) ?? '',
    // the server refuses it if the session is no longer this email's by the time the request lands
    ...(forEmail ? { for: forEmail.toLowerCase() } : {}),
  }
  const { data, error } = await supabase.rpc('submit_application', { p_answers: answers, p_profile: joinPayload(d) })
  if (owner !== directorySessionVersion()) return { ok: false, error: SWITCHED }
  useOnboarding.setState({ saving: false })
  const res = data as { ok: boolean; state?: string; status?: string } | null
  if (error || !res?.ok) {
    const msg = error
      ? error.code === 'PGRST202'
        ? 'Applications aren’t set up on the server yet.'
        : error.message
      : res?.state === 'member'
        ? 'You’re already in the city.'
        : res?.state === 'hidden'
          ? 'This account can’t apply.'
        : res?.state === 'other_account'
          ? SWITCHED
        : res?.state === 'in_review'
          ? 'Your application is already being reviewed.'
          : res?.state === 'signed_out'
            ? 'Sign in first.'
            : 'Some answers are too short or too long. Check them and try again.'
    useOnboarding.setState({ error: msg })
    return { ok: false, error: msg }
  }
  // the application keeps the answers now: this browser doesn't need them any more
  useOnboarding.getState().patch({ pendingSubmit: false, pendingApply: false, pendingFor: '', whatsapp: '', appWhy: '' })
  return { ok: true, status: res.status }
}

const SWITCHED = 'This browser is signed in as someone else now. Sign in again to finish.'

/**
 * The current session, if it is still `email`'s. A pending action is checked against the sign-in that triggered
 * it, but another tab can switch the account before it is written: then it is not written at all.
 */
export async function sessionOf(email?: string) {
  const { data } = await supabase!.auth.getSession()
  const s = data.session
  if (!s || (email && s.user.email?.toLowerCase() !== email.toLowerCase())) return null
  return s
}

/** Starts one way in. Whatever an earlier, abandoned flow left pending is dropped, so a sign-in finishes only this one. */
export function beginFlow(path: 'invite' | 'pay', code = '') {
  useOnboarding.getState().patch({ pendingApply: path === 'pay', pendingInvite: path === 'invite' ? code : '' })
}

/**
 * What to finish now that `email` has signed in. Only what was started for that same email: on a shared browser
 * the next person's sign-in must not redeem or apply with the last person's draft ('stale': drop it).
 */
export function pendingAction(d: Draft, email: string | undefined): 'apply' | 'invite' | 'profile' | 'stale' | null {
  if (!d.pendingApply && !d.pendingSubmit) return null
  if (!email || email.toLowerCase() !== d.pendingFor) return 'stale'
  if (d.pendingApply) return 'apply'
  return d.pendingInvite ? 'invite' : 'profile'
}

// What this browser keeps for one person: the draft (this file), the applied and sign-in hints (access.ts) and a
// guest's status (status.ts). Signing out forgets them all, so the next person on this browser starts clean.
const PERSONAL_KEYS = ['pob.applied', 'pob.signin', 'dob.status']

export function clearOnboardingDraft() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // non-critical
  }
  useOnboarding.setState({ draft: { ...EMPTY }, step: 0, mail: 'idle', saving: false, error: null })
}

export async function signOut() {
  await supabase?.auth.signOut()
  for (const k of PERSONAL_KEYS) {
    try {
      localStorage.removeItem(k)
    } catch {
      // non-critical
    }
  }
  clearOnboardingDraft()
  await refreshDirectory()
}
