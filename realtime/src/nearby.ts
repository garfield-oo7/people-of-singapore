import { speech, volume } from '../../shared/net/nearby'
import { member } from './auth'
import type { Env } from './env'

type Seat = {
  uid: string | null
  exp: number
  member: boolean
  hello: boolean
  move: { x: number; z: number } | null
  underpass?: boolean
}
type Participant = {
  seat: Seat
  revision: string | null
  blocked: Set<string>
  listening: boolean
  until: number
  roster: string
  audio: number[]
}
type Quota = { join: number; text: number[]; audio: number[] }

async function exclusions(env: Env, token: string, uid: string) {
  // The normal dev/staging load-test gate. Production always goes through Supabase.
  if (token.startsWith('loadtest:')) return (await member(env, token))?.uid === uid ? { blocked: [], revision: null } : null
  try {
    const res = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/nearby_access', {
      method: 'POST',
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    const result = await res.json<{ uid: string; blocked: string[]; revision: string } | null>()
    return result?.uid === uid && Array.isArray(result.blocked) && typeof result.revision === 'string' ? result : null
  } catch {
    return null
  }
}

function send(ws: WebSocket, value: object) {
  try { ws.send(JSON.stringify(value)) } catch { /* socket closing */ }
}

function allow(queue: number[], limit: number, interval: number, now: number) {
  while (queue.length && queue[0] <= now - interval) queue.shift()
  if (queue.length >= limit) return false
  queue.push(now)
  return true
}

function gain(a: Participant, b: Participant, now: number) {
  const x = a.seat, y = b.seat
  if (a === b || !x.move || !y.move || !x.uid || !y.uid || now >= a.until || now >= b.until ||
      a.blocked.has(y.uid) || b.blocked.has(x.uid)) return 0
  return volume({ ...x.move, underpass: x.underpass }, { ...y.move, underpass: y.underpass })
}

/** Only opted-in sockets keep this channel awake. Never store tokens, speech or text. */
export class NearbyRoom {
  private participants = new Map<WebSocket, Participant>()
  private pending = new Map<WebSocket, symbol>()
  private quotas = new WeakMap<WebSocket, Quota>()
  private timer?: ReturnType<typeof setInterval>
  private batch?: Promise<void>
  private checking: Promise<void> = Promise.resolve()

  // Share one fresh check across messages that have already arrived. Never
  // reuse a response for a later frame. A slow check coalesces the next batch.
  private validate(env: Env) {
    if (!this.batch) {
      this.batch = this.checking.then(async () => {
        this.batch = undefined
        const seats = [...this.participants].filter(([, p]) => p.revision !== null)
        if (!seats.length) return
        const valid = new Set<string>()
        try {
          const res = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/nearby_current', {
            method: 'POST',
            headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_revisions: seats.map(([, p]) => p.revision) }),
            signal: AbortSignal.timeout(1500),
          })
          if (res.ok) {
            const revisions = await res.json<string[]>()
            if (Array.isArray(revisions)) for (const id of revisions) valid.add(id)
          }
        } catch { /* A failed check revokes access, leaving the game running. */ }
        for (const [ws, p] of seats) {
          if (this.participants.get(ws) !== p || valid.has(p.revision!)) continue
          this.leave(ws)
          send(ws, { joined: false })
        }
      })
      this.checking = this.batch
    }
    return this.batch
  }

  leave(ws: WebSocket) {
    this.pending.delete(ws)
    this.participants.delete(ws)
    if (!this.participants.size && this.timer) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }

  private refresh() {
    const now = Date.now()
    for (const [ws, p] of this.participants) {
      if (now >= p.until) {
        this.leave(ws)
        send(ws, { joined: false })
        continue
      }
      const peers: string[] = []
      for (const other of this.participants.values()) if (gain(p, other, now)) peers.push(other.seat.uid!)
      const roster = peers.join(',')
      if (roster !== p.roster) {
        p.roster = roster
        send(ws, { peers })
      }
    }
  }

  async receive(ws: WebSocket, seat: Seat, raw: string, env: Env) {
    const now = Date.now()
    if (!seat.hello || !seat.member || !seat.uid || seat.exp * 1000 <= now || raw.length > 4608) return
    let m
    try { m = JSON.parse(raw) } catch { return }
    if (!m || typeof m !== 'object') return
    if (m.leave === true) return this.leave(ws)
    let q = this.quotas.get(ws)
    if (!q) this.quotas.set(ws, q = { join: 0, text: [], audio: [] })
    if (typeof m.join === 'string') {
      if (now < q.join) return send(ws, { joined: false })
      q.join = now + 1500
      const attempt = Symbol()
      this.pending.set(ws, attempt)
      const access = await exclusions(env, m.join, seat.uid)
      if (this.pending.get(ws) !== attempt) return
      this.pending.delete(ws)
      const until = Math.min(seat.exp * 1000, now + 65000)
      if (!access || until <= Date.now()) {
        this.leave(ws)
        return send(ws, { joined: false })
      }
      const current = this.participants.get(ws)
      this.participants.set(ws, {
        seat, revision: access.revision, blocked: new Set(access.blocked), until, listening: current?.listening ?? false, roster: current?.roster ?? '', audio: current?.audio ?? [],
      })
      send(ws, { joined: true })
      if (!this.timer) this.timer = setInterval(() => this.refresh(), 700)
      return
    }
    const p = this.participants.get(ws)
    if (!p || p.until <= now) return
    if (typeof m.listen === 'boolean') {
      p.listening = m.listen
      return
    }
    const line = speech(m)
    if (!line) return
    const voice = 'audio' in line
    if (voice && (!p.listening || !allow(q.audio, 13, 1000, now))) return
    if (!voice && !allow(q.text, 4, 5000, now)) return send(ws, { limited: true })
    // Only people already in range may receive this line. Recheck after
    // the async moderation gate in case of movement, leave or account change.
    const targets = [...this.participants].filter(([, listener]) =>
      (!voice || listener.listening) && gain(p, listener, now))
    if (!targets.length) return
    await this.validate(env)
    const at = Date.now()
    if (this.participants.get(ws) !== p || (voice && (!p.listening || at - now > 400))) return
    for (const [other, listener] of targets) {
      if (this.participants.get(other) !== listener || (voice && !listener.listening)) continue
      const level = gain(p, listener, at)
      // Keep crowded areas from saturating a phone's downlink.
      if (level && (!voice || allow(listener.audio, 32, 1000, at))) {
        send(other, { from: seat.uid, ...line, level })
      }
    }
  }
}
