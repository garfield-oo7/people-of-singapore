import { shallow } from 'zustand/shallow'
import { supabase } from '@/lib/supabase'
import { CLOSE, ROOM_DISTRICTS, SEND_HZ } from '@shared/net/config'
import { Op, decodeServer, encodeHello, encodePos, qPos, qYaw, type Anim } from '@shared/net/protocol'
import { active } from '../districts/active'
import { player } from '../people/bodies'
import { directorySessionVersion, useDirectory } from '../people/directory'
import { useGame } from '../store'
import { addRemote, clearRemotes, pushSample, remotes } from './remotes'
import { useNet } from './useNet'

// LIVE CITY connection (CLAUDE.md Phase 8A). Approved members only: guests, ghosts and applicants never
// connect (they see everyone wandering, as before). One socket to the room for the district you're in.
// Sends your position 10× a second while it changes; receives the members near you. If anything fails,
// everyone goes back to wandering and the game carries on exactly as before; it reconnects with backoff.

const BASE = (process.env.NEXT_PUBLIC_REALTIME_URL ?? '').replace(/\/$/, '')
const WS_BASE = BASE.replace(/^http/, 'ws')
// keepalive: the room answers 'ping' with 'pong' without waking up (setWebSocketAutoResponse)
const PING_MS = 3_000
const CITY_POLL_MS = 15_000
const MAX_BACKOFF_MS = 30_000

let ws: WebSocket | null = null
let wantDistrict: string | null = null
let gen = 0
let tries = 0
let retry: ReturnType<typeof setTimeout> | null = null
let sender: ReturnType<typeof setInterval> | null = null
let keepalive: ReturnType<typeof setInterval> | null = null
let poller: ReturnType<typeof setInterval> | null = null
let lastCorrect = 0
/** away (stood still too long): where you stood, and the check that rejoins once you move */
let awayAt: { x: number; z: number } | null = null
let awayWatch: ReturnType<typeof setInterval> | null = null
const slots = new Map<number, string>()
let sent = { qx: NaN, qz: NaN, qyaw: NaN, anim: -1, sit: false, underpass: false }

const ANIM_ID: Record<string, Anim> = { idle: 0, walk: 1, run: 2 }

function setLive(fn: (s: Set<string>) => void) {
  const next = new Set(useNet.getState().live)
  fn(next)
  useNet.setState({ live: next })
}

function stopAwayWatch() {
  if (awayWatch) clearInterval(awayWatch)
  awayWatch = null
  awayAt = null
}

/**
 * The room took you off the live map for standing still (AWAY_MS). Nothing on screen changes for you;
 * to everyone else you wander like other offline members. The first step you take puts you back live.
 */
function away() {
  useNet.setState({ status: 'away' })
  awayAt = player.pos ? { x: player.pos.x, z: player.pos.z } : null
  awayWatch = setInterval(() => {
    const p = player.pos
    if (!p || !wantDistrict) return
    const moved = !awayAt || Math.hypot(p.x - awayAt.x, p.z - awayAt.z) > 0.3 || player.anim !== 'idle'
    if (!moved) return
    stopAwayWatch()
    tries = 0
    void connect()
  }, 500)
}

/** Close the socket and forget everyone in it (they go back to wandering). */
function teardown() {
  stopAwayWatch()
  gen++
  if (sender) clearInterval(sender)
  if (keepalive) clearInterval(keepalive)
  sender = keepalive = null
  if (ws) {
    ws.onclose = ws.onmessage = ws.onopen = ws.onerror = null
    try {
      ws.close(1000)
    } catch {
      // already closed
    }
  }
  ws = null
  slots.clear()
  clearRemotes()
  useNet.setState({ live: new Set(), room: null, hereNow: 0 })
}

function sendPing(sock: WebSocket) {
  if (sock.readyState !== WebSocket.OPEN) return
  sock.send('ping')
}

function scheduleRetry() {
  if (retry || !wantDistrict) return
  const wait = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** tries) * (0.7 + Math.random() * 0.6)
  tries++
  retry = setTimeout(() => {
    retry = null
    if (useNet.getState().status !== 'replaced') void connect() // a paused tab waits for PLAY HERE
  }, wait)
}

async function token() {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  return data.session?.access_token ?? ''
}

/** Send your position when it changed (2 cm, a facing step, walk/run/idle, or sitting down or getting up). */
function sendPos() {
  if (!ws || ws.readyState !== WebSocket.OPEN || !player.pos) return
  const qx = qPos(player.pos.x)
  const qz = qPos(player.pos.z)
  const qyaw = qYaw(player.facing)
  const anim = ANIM_ID[player.anim] ?? 0
  const sit = player.sit
  const bridges = active.def?.footbridges
  const { x, y, z } = player.pos
  // Send the lower layer on the surrounding quay too, so rounded and interpolated
  // positions at the edge of the overlap stay on the sender's floor.
  const underpass = !!bridges && bridges.deckAt(x, z, y) < 0
  if (Math.abs(qx - sent.qx) < 2 && Math.abs(qz - sent.qz) < 2 && qyaw === sent.qyaw && anim === sent.anim && sit === sent.sit && underpass === sent.underpass) return
  sent = { qx, qz, qyaw, anim, sit, underpass }
  ws.send(encodePos({ x: player.pos.x, z: player.pos.z, yaw: player.facing, anim, sit, underpass }))
}

async function connect() {
  const district = wantDistrict
  if (!district || !BASE) return
  teardown()
  const my = gen
  useNet.setState({ status: 'connecting' })
  try {
    const t = await token()
    if (my !== gen) return
    if (!t) throw new Error('signed out')
    // heading to someone (here, or through the portal): ask for their shard
    const g = useGame.getState()
    const to = g.trip?.target ?? g.travel?.then
    const q = new URLSearchParams({ d: district })
    if (to?.kind === 'person' && /^[0-9a-f-]{36}$/i.test(to.id)) q.set('with', to.id)
    const res = await fetch(`${BASE}/assign?${q}`, { headers: { Authorization: `Bearer ${t}` } })
    if (my !== gen) return
    if (res.status === 401) return notMember()
    if (!res.ok) throw new Error(`assign ${res.status}`)
    const a = (await res.json()) as { room: string; counts: Record<string, number>; rooms: Record<string, number>; online: Record<string, string> }
    if (my !== gen) return
    useNet.setState((s) => ({
      cityCounts: a.counts,
      cityRooms: a.rooms ?? {},
      online: shallow(s.online, a.online) ? s.online : a.online,
      room: a.room,
    }))

    const sock = new WebSocket(`${WS_BASE}/room/${encodeURIComponent(a.room)}`)
    sock.binaryType = 'arraybuffer'
    ws = sock
    sock.onopen = () => sock.send(encodeHello(t))
    sock.onmessage = (e) => {
      if (typeof e.data === 'string') return // the keepalive's "pong"
      const m = decodeServer(e.data as ArrayBuffer)
      if (!m) return
      switch (m.op) {
        case Op.Welcome:
          tries = 0
          if (m.tookOver) useGame.getState().showToast('LIVE HERE · YOUR OTHER TAB OR DEVICE IS PAUSED', 'info')
          sent = { qx: NaN, qz: NaN, qyaw: NaN, anim: -1, sit: false, underpass: false }
          useNet.setState({ status: 'live' })
          sendPos()
          sender = setInterval(sendPos, 1000 / SEND_HZ)
          sendPing(sock)
          keepalive = setInterval(() => sendPing(sock), PING_MS)
          break
        case Op.Join:
          setLive((s) => {
            for (const p of m.people) {
              slots.set(p.slot, p.uid)
              addRemote(p.uid)
              s.add(p.uid)
            }
          })
          break
        case Op.Leave:
          setLive((s) => {
            for (const slot of m.slots) {
              const id = slots.get(slot)
              slots.delete(slot)
              if (!id) continue
              remotes.delete(id)
              s.delete(id)
            }
          })
          break
        case Op.Snap:
          for (const en of m.entries) {
            const id = slots.get(en.slot)
            if (id) pushSample(id, en)
          }
          break
        case Op.Count:
          useNet.setState({ hereNow: m.members })
          break
        case Op.Correct:
          // the room didn't accept a move (a jump it can't explain): rejoin, which places you where you are
          if (Date.now() - lastCorrect > 5000) {
            lastCorrect = Date.now()
            void connect()
          }
          break
      }
    }
    sock.onclose = (e) => {
      if (my !== gen) return
      teardown()
      if (e.code === CLOSE.NOT_MEMBER) return notMember()
      if (e.code === CLOSE.EXPIRED) {
        // the login token ran out; supabase-js has a fresh one by now
        tries = 0
        void connect()
        return
      }
      if (e.code === CLOSE.AWAY) return away()
      if (e.code === CLOSE.REPLACED) {
        // you went live in another tab or device: this one pauses until you choose PLAY HERE
        useNet.setState({ status: 'replaced' })
        return
      }
      useNet.setState({ status: 'down' })
      if (e.code === CLOSE.FULL) {
        tries = 0
        void connect()
      } else scheduleRetry()
    }
  } catch {
    if (my !== gen) return
    useNet.setState({ status: 'down' })
    scheduleRetry()
  }
}

/** Wait for the city to recognise approval before requesting another seat. */
function notMember() {
  teardown()
  if (retry) clearTimeout(retry)
  retry = null
  useNet.setState({ status: 'off' })
}

async function readCity() {
  if (!BASE || !wantDistrict || document.visibilityState !== 'visible') return
  try {
    const owner = directorySessionVersion()
    const t = await token()
    if (!t || owner !== directorySessionVersion() || document.visibilityState !== 'visible') return
    const res = await fetch(`${BASE}/city`, { headers: { Authorization: `Bearer ${t}` } })
    if (!res.ok) return
    const c = (await res.json()) as { counts: Record<string, number>; rooms: Record<string, number>; online: Record<string, string> }
    if (!wantDistrict || owner !== directorySessionVersion()) return
    if (useNet.getState().status === 'off') void connect()
    useNet.setState((s) => {
      const cityCounts = shallow(s.cityCounts, c.counts) ? s.cityCounts : c.counts
      const rooms = c.rooms ?? {}
      const cityRooms = shallow(s.cityRooms, rooms) ? s.cityRooms : rooms
      const online = shallow(s.online, c.online) ? s.online : c.online
      return cityCounts === s.cityCounts && cityRooms === s.cityRooms && online === s.online ? s : { cityCounts, cityRooms, online }
    })
  } catch {
    // counts just stay as they were
  }
}

/** Join the room for this district (null = leave). */
function want(district: string | null) {
  const d = district && (ROOM_DISTRICTS as readonly string[]).includes(district) ? district : null
  if (d === wantDistrict) return
  wantDistrict = d
  if (retry) clearTimeout(retry)
  retry = null
  tries = 0
  if (!d) {
    teardown()
    // travelling keeps "paused" (another tab or device is live); anything else is just off
    if (useNet.getState().status !== 'replaced') useNet.setState({ status: 'off' })
    return
  }
  // paused because another tab or device is live: PLAY HERE decides, not travelling
  if (useNet.getState().status === 'replaced') return
  void connect()
}

/** PLAY HERE: make this tab the live one again (the other tab or device pauses). */
export function takeOver() {
  if (!wantDistrict || useNet.getState().status !== 'replaced') return
  if (retry) clearTimeout(retry)
  retry = null
  tries = 0
  void connect()
}

/** Wire the connection to the game: playing in a district = in its room. Returns a stop function. */
export function startNet() {
  if (!BASE) return () => {}
  // members only: playing in a district, as an approved member, = in its room
  const sync = () => {
    const g = useGame.getState()
    const isMember = useDirectory.getState().me?.status === 'approved'
    want(isMember && g.phase === 'play' && !g.travel ? g.district : null)
  }
  sync()
  const unGame = useGame.subscribe((s, p) => {
    if (s.phase !== p.phase || s.district !== p.district || !!s.travel !== !!p.travel) sync()
  })
  // signing in or out, or being approved, changes who you are in the room: rejoin
  const unDir = useDirectory.subscribe((s, p) => {
    if (s.userId === p.userId && s.me?.status === p.me?.status) return
    // a different account (or signed out): the "live in another tab" pause no longer applies
    if (s.userId !== p.userId && useNet.getState().status === 'replaced') useNet.setState({ status: 'off' })
    const before = wantDistrict
    sync()
    if (before && wantDistrict === before) void connect()
  })
  void readCity()
  poller = setInterval(readCity, CITY_POLL_MS)
  const onVisible = () => {
    if (document.visibilityState !== 'visible') return
    void readCity()
    // back on this tab: rejoin if the connection dropped (never silently take over from another tab)
    if (wantDistrict && useNet.getState().status === 'down') {
      if (retry) clearTimeout(retry)
      retry = null
      tries = 0
      void connect()
    }
  }
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    unGame()
    unDir()
    document.removeEventListener('visibilitychange', onVisible)
    if (poller) clearInterval(poller)
    poller = null
    wantDistrict = null
    if (retry) clearTimeout(retry)
    retry = null
    teardown()
  }
}

/** Bind to this live socket only. A replacement socket must explicitly rejoin. */
export function nearbyConnection(receive: (line: string) => void) {
  const socket = ws
  if (!socket || useNet.getState().status !== 'live') return null
  let closed = false
  function message(e: MessageEvent) {
    if (socket === ws && typeof e.data === 'string' && e.data !== 'pong') receive(e.data)
  }
  socket.addEventListener('message', message)
  const send = (data: object) => {
    if (closed || socket !== ws || socket.readyState !== WebSocket.OPEN) return false
    if ('audio' in data && socket.bufferedAmount > 4800) return false
    socket.send(JSON.stringify(data))
    return true
  }
  return {
    send,
    async join() {
      const owner = directorySessionVersion()
      const join = await token()
      return !!join && owner === directorySessionVersion() && send({ join })
    },
    close() {
      socket.removeEventListener('message', message)
      send({ leave: true })
      closed = true
    },
  }
}
