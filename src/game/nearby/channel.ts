import { speech, volume, type Position, type Speech } from '../../../shared/net/nearby'
import { active } from '../districts/active'
import { useGuestPlayer } from '../guestPlayer'
import { nearbyConnection } from '../net/client'
import { player } from '../people/bodies'
import { useDirectory } from '../people/directory'

export type Peer = { id: string; name: string }
export type Channel = {
  send: (line: Speech | { listen: boolean }) => boolean
  close: () => void
}
type Events = {
  peers: (people: Peer[]) => void
  line: (peer: Peer, line: Speech, level: number) => void
  ready: () => void
  failed: () => void
  limited: () => void
}

export function memberChannel(events: Events): Channel | null {
  let closed = false
  const person = (id: string) => ({ id, name: useDirectory.getState().real.find(p => p.id === id)?.name ?? 'Member' })
  const fail = () => { if (!closed) events.failed() }
  let timer: ReturnType<typeof setTimeout>
  const socket = nearbyConnection(raw => {
    let m
    try { m = JSON.parse(raw) } catch { return }
    if (!m || typeof m !== 'object') return
    if (m.joined === false) return fail()
    if (m.joined === true) {
      clearTimeout(timer)
      return events.ready()
    }
    if (m.limited) return events.limited()
    if (Array.isArray(m.peers)) return events.peers(m.peers.map(person))
    const line = speech(m)
    if (line && typeof m.from === 'string' && m.level > 0 && m.level <= 1) events.line(person(m.from), line, m.level)
  })
  if (!socket) return null
  const renew = () => {
    timer = setTimeout(fail, 12000)
    void socket.join().then(sent => { if (!sent) fail() }).catch(fail)
  }
  renew()
  const refresh = setInterval(renew, 45000)
  return {
    send: socket.send,
    close() {
      closed = true
      clearTimeout(timer)
      clearInterval(refresh)
      socket.close()
    },
  }
}

function position(): Position | null {
  if (!player.pos) return null
  const { x, y, z } = player.pos
  return { x, z, underpass: (active.def.footbridges?.deckAt(x, z, y) ?? 0) < 0 }
}

/** Same-origin localhost rehearsal only. Use a separate inbox for each tab
 * so out-of-range tabs never receive a broadcast containing the message. */
export function localChannel(district: string, events: Events): Channel {
  const { id, name } = useGuestPlayer.getState()
  const key = 'pos-nearby-' + district
  const lobby = new BroadcastChannel(key)
  const inbox = new BroadcastChannel(key + id)
  const others = new Map<string, Peer & { at: number; pos: Position; listening: boolean; out: BroadcastChannel }>()
  let listening = false
  let roster = ''
  const update = () => {
    const here = position()
    const peers: Peer[] = []
    for (const peer of others.values()) {
      if (Date.now() - peer.at > 2500) {
        peer.out.close()
        others.delete(peer.id)
      } else if (here && volume(here, peer.pos)) peers.push({ id: peer.id, name: peer.name })
    }
    const next = peers.map(p => p.id).join(',')
    if (next !== roster) events.peers(peers)
    roster = next
  }
  const announce = () => {
    lobby.postMessage({ id, name, listening, pos: position() })
    update()
  }
  lobby.onmessage = ({ data: m }) => {
    if (!m || !/^guest-[a-f0-9]{32}$/.test(m.id) || m.id === id) return
    const prev = others.get(m.id)
    if (!m.pos) {
      prev?.out.close()
      others.delete(m.id)
    } else if (typeof m.name === 'string') {
      others.set(m.id, { ...m, name: m.name.slice(0, 24), at: Date.now(), out: prev?.out ?? new BroadcastChannel(key + m.id) })
      if (!prev) announce()
    }
    update()
  }
  inbox.onmessage = ({ data: m }) => {
    const here = position()
    const peer = others.get(m?.from)
    const line = speech(m)
    if (!here || !peer || !line || !m.pos || ('audio' in line && !listening)) return
    const level = volume(here, m.pos)
    if (level) events.line({ id: peer.id, name: peer.name }, line, level)
  }
  const pulse = setInterval(announce, 400)
  announce()
  events.ready()
  return {
    send(line) {
      if ('listen' in line) {
        listening = line.listen
        announce()
        return true
      }
      const pos = position()
      if (!pos) return false
      let sent = false
      for (const peer of others.values()) {
        if (Date.now() - peer.at > 2500 || !volume(pos, peer.pos) || ('audio' in line && !peer.listening)) continue
        peer.out.postMessage({ from: id, pos, ...line })
        sent = true
      }
      return sent
    },
    close() {
      clearInterval(pulse)
      lobby.postMessage({ id })
      lobby.close()
      inbox.close()
      for (const peer of others.values()) peer.out.close()
    },
  }
}
