'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { NEAR_METRES, speech, TEXT_LIMIT } from '../../../shared/net/nearby'
import { guestOnly } from '../accessMode'
import { useMap } from '../map/state'
import { localChannel, memberChannel, type Channel, type Peer } from '../nearby/channel'
import { Voice } from '../nearby/voice'
import { useNet } from '../net/useNet'
import { isTouch } from '../device'
import { isTyping } from '../player/input'
import { useGame } from '../store'
import './nearby.css'

type Line = { author: Peer; text: string }
type Mic = 'off' | 'requesting' | 'on'

export function Nearby() {
  const district = useGame(g => g.district)
  const busy = useGame(g => g.paused || !!g.travel || g.portalOpen || g.searchOpen || !!g.openId ||
    g.statusOpen || g.profileOpen || g.invitesOpen || g.connectOpen || g.trackStage === 'fly')
  const map = useMap(s => s.open)
  const live = useNet(n => n.status === 'live' ? n.room : null)
  const local = guestOnly && typeof BroadcastChannel !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  if (busy || map || (!local && !live)) return null
  return <NearbyToggle key={live ?? district} local={local} district={district} />
}

function NearbyToggle({ local, district }: { local: boolean; district: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (open) return
    const hotkey = (e: KeyboardEvent) => {
      if (e.code === 'KeyY' && !e.repeat && !isTyping(e) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', hotkey)
    return () => window.removeEventListener('keydown', hotkey)
  }, [open])
  if (open) return <Conversation local={local} district={district} leave={() => setOpen(false)} />
  return (
    <button type="button" className="slant hud-find near-toggle" onClick={() => setOpen(true)} aria-label="Join nearby chat" aria-keyshortcuts="Y">
      <span className="unslant"><span className="near-bubble" /> NEARBY <span className="keycap">Y</span></span>
    </button>
  )
}

function Conversation({ local, district, leave }: { local: boolean; district: string; leave: () => void }) {
  const channel = useRef<Channel | null>(null)
  const voice = useRef<Voice | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const [collapsed, collapse] = useState(false)
  const [connected, connect] = useState<'joining' | 'ready' | 'failed'>('joining')
  const [listening, listen] = useState(false)
  const [mic, setMic] = useState<Mic>('off')
  const [notice, notify] = useState('')
  const [peers, setPeers] = useState<Peer[]>([])
  const [lines, setLines] = useState<Line[]>([])
  const [draft, setDraft] = useState('')
  const [unread, setUnread] = useState(0)
  const [muted, setMuted] = useState(new Set<string>())
  const silenced = useRef(muted)
  const folded = useRef(false)
  const recent = useRef<number[]>([])
  const speaker = useRef(new Map<string, number>())
  const [speaking, setSpeaking] = useState<string[]>([])

  function stopMic() {
    voice.current?.stopMic()
    setMic('off')
  }

  function disconnectAudio() {
    channel.current?.send({ listen: false })
    voice.current?.close()
    voice.current = null
    listen(false)
    setMic('off')
    speaker.current.clear()
    setSpeaking([])
  }

  function add(author: Peer, text: string) {
    setLines(previous => [...previous.slice(-49), { author, text }])
    if (folded.current) setUnread(n => n + 1)
  }

  useEffect(() => {
    let disposed = false
    const failed = () => {
      if (disposed) return
      disconnectAudio()
      channel.current?.close()
      channel.current = null
      connect('failed')
      setPeers([])
      fold(false)
    }
    const events = {
      ready: () => connect('ready'),
      failed,
      limited: () => notify('Slow down a moment before sending again.'),
      peers: (people: Peer[]) => {
        setPeers(people)
        for (const id of speaker.current.keys()) if (!people.some(p => p.id === id)) voice.current?.silence(id)
      },
      line: (author: Peer, line: NonNullable<ReturnType<typeof speech>>, level: number) => {
        if (silenced.current.has(author.id)) return
        if ('text' in line) add(author, line.text)
        else if (voice.current && !document.hidden) {
          speaker.current.set(author.id, performance.now() + 450)
          voice.current.play(author.id, line.audio, level)
        }
      },
    }
    try {
      channel.current = local ? localChannel(district, events) : memberChannel(events)
      if (!channel.current) failed()
    } catch { failed() }

    const hide = () => { if (document.hidden) disconnectAudio() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', disconnectAudio)
    window.addEventListener('blur', stopMic)
    const speakers = speaker.current
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', disconnectAudio)
      window.removeEventListener('blur', stopMic)
      channel.current?.close()
      channel.current = null
      voice.current?.close()
      voice.current = null
      speakers.clear()
    }
  }, [local, district])

  useEffect(() => {
    if (!listening) return
    const timer = setInterval(() => {
      const now = performance.now()
      for (const [id, end] of speaker.current) if (end < now) speaker.current.delete(id)
      const ids = [...speaker.current.keys()]
      setSpeaking(prev => ids.join() === prev.join() ? prev : ids)
    }, 200)
    return () => clearInterval(timer)
  }, [listening])

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [lines, collapsed])

  async function toggleListen() {
    notify('')
    if (voice.current) return disconnectAudio()
    let audio: Voice | null = null
    try {
      audio = voice.current = new Voice()
      await audio.listen()
      if (voice.current !== audio) return
      if (!channel.current?.send({ listen: true })) throw new Error('Disconnected')
      listen(true)
    } catch {
      if (voice.current !== audio) return
      disconnectAudio()
      notify('Audio could not start. Text chat is still available.')
    }
  }

  async function toggleMic() {
    notify('')
    const audio = voice.current
    if (!audio || mic !== 'off') return stopMic()
    if (!navigator.mediaDevices?.getUserMedia) return notify('Microphone access needs HTTPS or localhost and a supported browser.')
    setMic('requesting')
    try {
      const on = await audio.start(data => channel.current?.send({ audio: data }), stopMic)
      if (audio === voice.current && on) setMic('on')
    } catch {
      if (voice.current !== audio) return
      stopMic()
      notify('Microphone unavailable. Check browser permission and try again.')
    }
  }

  function toggleMute(id: string) {
    const next = new Set(silenced.current)
    if (next.has(id)) next.delete(id)
    else {
      next.add(id)
      voice.current?.silence(id)
      speaker.current.delete(id)
      setLines(lines => lines.filter(line => line.author.id !== id))
    }
    silenced.current = next
    setMuted(next)
  }

  function send() {
    const line = speech({ text: draft })
    if (!line || !('text' in line)) return
    const now = Date.now()
    recent.current = recent.current.filter(t => now - t < 5000)
    if (recent.current.length >= 4) return notify('Four messages in five seconds. Try again shortly.')
    if (!peers.length || !channel.current?.send(line)) return notify('No one is in range yet.')
    recent.current.push(now)
    add({ id: 'self', name: 'You' }, line.text)
    setDraft('')
    notify('')
  }

  useEffect(() => {
    const unlock = () => {
      if (document.pointerLockElement) document.exitPointerLock()
      if (!isTouch) document.querySelector<HTMLInputElement>('.near-panel input')?.focus()
    }
    if (!collapsed) unlock()
    const foldOnLook = () => {
      if (document.pointerLockElement) fold(true)
    }
    const hotkey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyY' || e.repeat || isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return
      e.preventDefault()
      if (collapsed) fold(false)
      else unlock()
    }
    document.addEventListener('pointerlockchange', foldOnLook)
    window.addEventListener('keydown', hotkey)
    return () => {
      document.removeEventListener('pointerlockchange', foldOnLook)
      window.removeEventListener('keydown', hotkey)
    }
  }, [collapsed])

  const micButton = <button type="button" className="near-mic" data-mic={mic} onClick={toggleMic} disabled={!listening}>
    {mic === 'requesting' ? 'Cancel mic' : mic === 'on' ? 'Mic on · mute' : 'Start mic'}
  </button>
  function fold(value: boolean) {
    folded.current = value
    collapse(value)
    setUnread(0)
  }
  return <>
    <button type="button" className="slant hud-find near-toggle" onClick={() => fold(!collapsed)} aria-expanded={!collapsed}>
      <span className="unslant">NEARBY · {unread ? unread + ' NEW' : peers.length} <span className="keycap">Y</span></span>
    </button>
    {collapsed && mic !== 'off' && micButton}
    {collapsed && listening && mic === 'off' && <button className="near-mic" onClick={disconnectAudio}>Audio on · stop</button>}
    {!collapsed && createPortal(
      <section aria-label="Nearby chat" className="near-panel" onKeyDown={e => {
        e.stopPropagation()
        if (e.key === 'Escape') fold(true)
      }}>
        <header>
          <strong>NEARBY · {NEAR_METRES} M</strong>
          <button type="button" aria-label="Minimise nearby chat" onClick={() => fold(true)}>−</button>
          <button type="button" onClick={leave}>Leave</button>
        </header>
        <p>{local ? 'Local tabs only' : 'Live members'} · {peers.length} nearby · No saved history</p>
        {connected === 'failed' ? <p role="alert">Chat unavailable. Leave and rejoin to retry.</p> : <>
          <div className="near-peers">
            {peers.map(p => <button key={p.id} type="button" aria-pressed={muted.has(p.id)}
              aria-label={p.name + (muted.has(p.id) ? ' · Unmute' : ' · Mute')}
              onClick={() => toggleMute(p.id)} data-speaking={speaking.includes(p.id)}>
              {speaking.includes(p.id) && !muted.has(p.id) && '● '}{p.name} · {muted.has(p.id) ? 'Unmute' : 'Mute'}
            </button>)}
          </div>
          <div className="near-log" ref={log} role="log">
            {!lines.length && <p>{connected === 'joining' ? 'Joining…' : peers.length ? 'Say hello. Your message goes to everyone in range.' :
              local ? 'Open the game in another tab in this district and join Nearby to try chat.' : 'Walk up to another member who has joined Nearby.'}</p>}
            {lines.map(({ author, text }, i) => <div key={i}><b>{author.name}</b> {text}</div>)}
          </div>
          <form onSubmit={e => { e.preventDefault(); send() }}>
            <input value={draft} onChange={e => setDraft(e.target.value)} aria-label="Nearby message" placeholder="Say something nearby…"
              maxLength={TEXT_LIMIT} autoComplete="off" />
            <button type="submit" disabled={!peers.length || !draft.trim()}>Send</button>
          </form>
          <div className="near-audio">
            <button type="button" disabled={connected !== 'ready'} onClick={toggleListen}>{listening ? 'Stop audio' : 'Listen'}</button>
            {micButton}
          </div>
          {notice && <p role="status">{notice}</p>}
        </>}
      </section>, document.body)}
  </>
}
