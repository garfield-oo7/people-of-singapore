// An application's profile snapshot as the review card renders it. The row is JSON from the database; the
// database checks its shape on the way in (supabase/migrations/20261125000400_application_gates.sql), but older
// rows predate that, so the card keeps only fields of the types it renders (security audit 2026-11-24, g01).

export type ReviewProfile = {
  name?: string
  role?: string
  company?: string
  location?: string
  building?: string
  previously?: string
  skills?: string[]
  portfolio?: string
  linkedin?: string
  x?: string
  open_to_work?: boolean
  /** the goal from signup; ACCEPT puts it above their head (supabase/migrations/20261125000100_goal.sql) */
  note_text?: string
  note_emoji?: string
}

const TEXT = ['name', 'role', 'company', 'location', 'building', 'previously', 'portfolio', 'linkedin', 'x', 'note_text', 'note_emoji'] as const

export function reviewProfile(raw: unknown): ReviewProfile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const src = raw as Record<string, unknown>
  const p: ReviewProfile = {}
  for (const k of TEXT) if (typeof src[k] === 'string') p[k] = src[k]
  if (Array.isArray(src.skills)) p.skills = src.skills.filter((s): s is string => typeof s === 'string')
  if (typeof src.open_to_work === 'boolean') p.open_to_work = src.open_to_work
  return p
}
