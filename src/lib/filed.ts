// Was an application filed before its owner confirmed the email? ACCEPT (approve_application) refuses those until
// the owner sends it again (security audit 2026-11-24, g03). The applicant's screen and the review card ask the same
// question, so they compare as Postgres does: instants, to the microsecond, whatever the offset or format.

const micros = (iso: string) => {
  const frac = /\.(\d+)/.exec(iso)?.[1] ?? ''
  return Date.parse(iso) * 1000 + Number((frac + '000000').slice(3, 6))
}

/** No confirmation yet counts as before. */
export const filedBefore = (created: string, confirmed: string | null | undefined) => !confirmed || micros(created) < micros(confirmed)
