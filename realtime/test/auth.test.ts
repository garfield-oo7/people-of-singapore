import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { member } from '../src/auth'
import type { Env } from '../src/env'

// Who gets into the live city (realtime/src/auth.ts). Security audit 2026-11-24:
// - g09: a member hidden by moderation must not get a new seat or a room from a cached "approved"; the 15 s /city
//   poll may reuse one for at most a minute, and a cached "no" never keeps a newly approved member out for long.
// - hardening: the load-test door opens only on dev and staging, never on a miscased or missing ENV_NAME.
// This file lives outside realtime/src so the worker's typecheck (workers types, no vitest) never sees it; the
// root vitest runs it.

const URL_ = 'https://project.supabase.test'
const env = (over: Partial<Env> = {}) =>
  ({ SUPABASE_URL: URL_, SUPABASE_PUBLISHABLE_KEY: 'pk', ENV_NAME: 'staging', ...over }) as Env
const status = new Map<string, string>()
let reads = 0
let key: CryptoKey

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const pair = await generateKeyPair('ES256', { extractable: true })
  key = pair.privateKey
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' }
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(String(input))
    if (u.pathname.endsWith('/jwks.json')) return Response.json({ keys: [jwk] })
    reads++
    const uid = u.searchParams.get('id')!.replace(/^eq\./, '')
    return Response.json(status.has(uid) ? [{ status: status.get(uid) }] : [])
  })
})
afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const token = (uid: string) =>
  new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject(uid)
    .setIssuer(`${URL_}/auth/v1`)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key)
const later = (ms: number) => vi.setSystemTime(Date.now() + ms)
const MIN = 60_000

describe('member()', () => {
  it('refuses a seat to a member hidden right after their approval was read', async () => {
    const uid = crypto.randomUUID()
    status.set(uid, 'approved')
    expect(await member(env(), await token(uid))).toMatchObject({ uid })
    status.set(uid, 'hidden')
    later(9 * MIN)
    expect(await member(env(), await token(uid))).toBeNull()
  })

  it('lets the /city poll reuse an approval for at most a minute', async () => {
    const uid = crypto.randomUUID()
    status.set(uid, 'approved')
    expect(await member(env(), await token(uid), { reuse: true })).toMatchObject({ uid })
    status.set(uid, 'hidden')
    later(30_000)
    const before = reads
    expect(await member(env(), await token(uid), { reuse: true })).toMatchObject({ uid })
    expect(reads).toBe(before)
    later(31_000)
    expect(await member(env(), await token(uid), { reuse: true })).toBeNull()
  })

  it('lets a newly approved member in within a minute', async () => {
    const uid = crypto.randomUUID()
    status.set(uid, 'pending')
    expect(await member(env(), await token(uid))).toBeNull()
    status.set(uid, 'approved')
    later(61_000)
    expect(await member(env(), await token(uid))).toMatchObject({ uid })
  })
})

describe('the load-test door', () => {
  const bot = 'loadtest:s3cret:7'
  it('opens on dev and staging with the right secret', async () => {
    expect(await member(env({ ENV_NAME: 'staging', LOADTEST_SECRET: 's3cret' }), bot)).toMatchObject({ uid: '00000000-0000-4000-8000-000000000007' })
    expect(await member(env({ ENV_NAME: 'dev', LOADTEST_SECRET: 's3cret' }), bot)).not.toBeNull()
  })

  it('stays shut with a wrong secret, in production, and on a miscased or missing ENV_NAME', async () => {
    expect(await member(env({ ENV_NAME: 'staging', LOADTEST_SECRET: 'other' }), bot)).toBeNull()
    expect(await member(env({ ENV_NAME: 'production', LOADTEST_SECRET: 's3cret' }), bot)).toBeNull()
    expect(await member(env({ ENV_NAME: 'Production' as Env['ENV_NAME'], LOADTEST_SECRET: 's3cret' }), bot)).toBeNull()
    expect(await member(env({ ENV_NAME: undefined as unknown as Env['ENV_NAME'], LOADTEST_SECRET: 's3cret' }), bot)).toBeNull()
  })
})
