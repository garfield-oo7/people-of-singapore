import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Env } from './env'

// Who is connecting (CLAUDE.md Phase 8A). The live city is for approved members only: everyone else is
// refused. The Supabase login token is checked against the project's PUBLIC signing keys (ES256, cached),
// then their own profile is read with their own token — the same RLS the game uses. No secrets here, and
// tokens are never logged or stored.

export type Member = { uid: string; exp: number }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Approval is re-read for every seat and room assignment, so a member hidden by moderation never gets a new one
// (security audit 2026-11-24, g09). Only the 15 s /city poll may reuse a "yes", for at most a minute, and a "no" is
// kept for a minute at most so a newly approved member is soon let in.
const REUSE_YES_MS = 60_000
const KEEP_NO_MS = 60_000
/** Load-test bots stay connected this long (they have no real token to expire). */
const BOT_SESSION_S = 2 * 3600

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null
let jwksFor = ''
const statusCache = new Map<string, { member: boolean; at: number }>()

function keys(env: Env) {
  if (!jwks || jwksFor !== env.SUPABASE_URL) {
    jwks = createRemoteJWKSet(new URL(`${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`), { cooldownDuration: 60_000 })
    jwksFor = env.SUPABASE_URL
  }
  return jwks
}

async function isApproved(env: Env, uid: string, token: string, reuse: boolean) {
  const hit = statusCache.get(uid)
  if (hit && Date.now() - hit.at < (hit.member ? (reuse ? REUSE_YES_MS : 0) : KEEP_NO_MS)) return hit.member
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${uid}&select=status`, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`profile ${res.status}`)
  const rows = (await res.json()) as { status?: string }[]
  const member = rows[0]?.status === 'approved'
  statusCache.set(uid, { member, at: Date.now() })
  return member
}

/** Compares a presented secret with the configured one in time that doesn't depend on where they differ. */
function sameSecret(given: string, secret: string) {
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(secret)
  let diff = a.length ^ b.length
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i]
  return diff === 0
}

/**
 * The load-test door: open only on an environment named exactly dev or staging, with the secret set and given.
 * An allowlist, so a miscased or missing ENV_NAME keeps it shut (security audit 2026-11-24, hardening).
 */
export const loadtestOpen = (env: Env, given: string | null | undefined) =>
  (env.ENV_NAME === 'dev' || env.ENV_NAME === 'staging') && !!env.LOADTEST_SECRET && given != null && sameSecret(given, env.LOADTEST_SECRET)

/** Load-test bots (dev/staging only): "loadtest:<secret>:<n>"; on local dev, also "loadtest:<secret>:<member id>". */
function bot(env: Env, token: string): Member | null {
  const [, secret, n = ''] = token.split(':')
  if (!loadtestOpen(env, secret)) return null
  const exp = Math.floor(Date.now() / 1000) + BOT_SESSION_S
  // standing in for a real member only on a local machine — never on a deployed server
  if (UUID.test(n)) return env.ENV_NAME === 'dev' ? { uid: n.toLowerCase(), exp } : null
  const i = Math.max(0, Math.min(0xffffff, Number(n) || 0))
  return { uid: `00000000-0000-4000-8000-${i.toString(16).padStart(12, '0')}`, exp }
}

/**
 * An approved member, or null (no token, bad token, expired, not approved, or Supabase unreachable).
 * `reuse`: the caller only reads the who's-online map, so an approval read in the last minute will do.
 */
export async function member(env: Env, token: string, { reuse = false } = {}): Promise<Member | null> {
  if (!token || token.length > 4096) return null
  if (token.startsWith('loadtest:')) return bot(env, token)
  try {
    const { payload } = await jwtVerify(token, keys(env), {
      issuer: `${env.SUPABASE_URL}/auth/v1`,
      audience: 'authenticated',
      algorithms: ['ES256'],
      requiredClaims: ['sub', 'exp'],
    })
    const uid = typeof payload.sub === 'string' && UUID.test(payload.sub) ? payload.sub.toLowerCase() : null
    if (!uid || typeof payload.exp !== 'number') return null
    return (await isApproved(env, uid, token, reuse)) ? { uid, exp: payload.exp } : null
  } catch {
    return null
  }
}

/** The bearer token on an HTTP request. */
export const bearer = (req: Request) => req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
