import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NearbyRoom } from '../src/nearby'
import type { Env } from '../src/env'
import { speech, volume } from '../../shared/net/nearby'

const env = { SUPABASE_URL: 'https://project.supabase.test', ENV_NAME: 'production' } as Env
const audio = 'A'.repeat(1600)
let room: NearbyRoom
function client(uid: string, x = 0) {
  const seat = { uid, hello: true, member: true, exp: Date.now() / 1000 + 300, move: { x, z: 0 }, underpass: false }
  const log: Record<string, unknown>[] = []
  const ws = { send: (raw: string) => log.push(JSON.parse(raw)) } as unknown as WebSocket
  const send = (line: object) => room.receive(ws, seat, JSON.stringify(line), env)
  return { seat, log, send, join: () => send({ join: uid }), leave: () => room.leave(ws) }
}
beforeEach(() => {
  vi.useFakeTimers()
  room = new NearbyRoom()
  vi.stubGlobal('fetch', async (_url: string, req: RequestInit) => {
    if (_url.endsWith('/nearby_current')) return Response.json(JSON.parse(req.body as string).p_revisions)
    const uid = new Headers(req.headers).get('Authorization')!.slice(7)
    return Response.json({ uid, revision: uid, blocked: uid === 'A' ? ['C'] : [] })
  })
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('limits the roster and delivery to accepted positions on the same floor, enforces both sides of a block', async () => {
  const a = client('A'), b = client('B', 4), c = client('C'), d = client('D', 14)
  for (const peer of [a, b, c, d]) await peer.join()
  vi.advanceTimersByTime(750)
  expect(a.log.at(-1)).toEqual({ peers: ['B'] })
  await a.send({ text: ' hey ', from: 'spoof', audio, level: 9000 })
  expect(b.log.at(-1)).toEqual({ text: 'hey', from: 'A', level: 10 / 11 })
  await c.send({ text: 'blocked' })
  await d.send({ text: 'out of range', x: 1 })
  b.seat.underpass = true
  await b.send({ text: 'underpass' })
  for (const peer of [a, c, d]) expect(peer.log.some(m => m.from === 'A' || peer === a && m.text)).toBe(false)
  expect(volume({ x: 0, z: 0 }, { x: NaN, z: 0 })).toBe(0)
})

it('requires opt-in by both speakers and listeners, limits bursts and drops expired seats', async () => {
  const a = client('A'), b = client('B')
  await a.join()
  await b.join()
  await a.send({ audio })
  await a.send({ listen: true })
  await a.send({ audio })
  expect(b.log).toEqual([{ joined: true }])
  await b.send({ listen: true })
  vi.advanceTimersByTime(1000)
  for (let i = 0; i < 17; i++) await a.send({ audio })
  expect(b.log.filter(m => m.audio)).toHaveLength(13)
  await b.send({ listen: false })
  vi.advanceTimersByTime(1100)
  await a.send({ audio })
  expect(b.log.filter(m => m.audio)).toHaveLength(13)
  for (let i = 0; i < 7; i++) await a.send({ text: 'hello' })
  expect(b.log.filter(m => m.text)).toHaveLength(4)
  vi.advanceTimersByTime(66000)
  await a.send({ text: 'after expiry' })
  expect(b.log.at(-1)).toEqual({ joined: false })
  expect(vi.getTimerCount()).toBe(0)
})

it('discards unknown, oversized, malformed and control-only content', () => {
  for (const m of [{ text: 'x'.repeat(241) }, { audio: 'A'.repeat(1599) }, { audio: '='.repeat(1600) },
    { text: '\n\t\u202e' }, null, 'text', {}]) expect(speech(m)).toBeNull()
})

it('fails closed on account mismatch, unavailable membership, pre-hello and leave during a pending join', async () => {
  const a = client('A')
  await a.send({ join: 'B' })
  expect(a.log).toEqual([{ joined: false }])
  vi.advanceTimersByTime(1700)
  const pending = a.join()
  a.leave()
  await pending
  expect(a.log).toHaveLength(1)
  const b = client('B')
  b.seat.hello = false
  await b.join()
  expect(b.log).toHaveLength(0)
  b.seat.hello = true
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  await b.join()
  expect(b.log).toEqual([{ joined: false }])
})

it.each(['A', 'B'])('stops the very next delivery when %s changes approval or blocks on another device', async revoked => {
  const a = client('A'), b = client('B')
  await a.join()
  await b.join()
  await a.send({ text: 'before' })
  await a.send({ listen: true })
  await b.send({ listen: true })
  const check = vi.fn(async () => Response.json(['A', 'B'].filter(uid => uid !== revoked)))
  vi.stubGlobal('fetch', check)
  await Promise.all([a.send({ text: 'after' }), b.send({ audio })])
  expect(check).toHaveBeenCalledTimes(1)
  expect(b.log.flatMap(m => m.text ?? [])).toEqual(['before'])
  expect(a.log.some(m => m.audio)).toBe(false)
  expect((revoked === 'A' ? a : b).log.at(-1)).toEqual({ joined: false })
})

it('does not send to a listener who leaves or moves during the access check', async () => {
  const a = client('A'), b = client('B'), c = client('D')
  await Promise.all([a.join(), b.join(), c.join()])
  const pending = a.send({ text: 'late' })
  b.leave()
  c.seat.move.x = 40
  await pending
  expect(b.log.some(m => m.text)).toBe(false)
  expect(c.log.some(m => m.text)).toBe(false)
})
