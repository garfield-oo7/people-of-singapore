'use client'

import './map.css'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { DISTRICTS, districtInfo, type DistrictId } from '../districts/registry'
import { useNet } from '../net/useNet'
import { player } from '../people/bodies'
import { getPeople } from '../people/directory'
import { activeStatus } from '../status'
import { isTyping, look } from '../player/input'
import { useGame } from '../store'
import { goTo, walkable } from '../travel/goTo'
import { useRoute } from '../travel/route'
import type { TravelTarget } from '../travel/target'
import { geomOf, mapPlaces } from './data'
import { paintMap, sizeCanvas } from './draw'
import {
  allBox,
  clampView,
  easeInOut,
  fitView,
  LANDING_ZOOM,
  layoutPins,
  pinAtPointer,
  lerpView,
  limitsFor,
  panBy,
  pinsOf,
  regionBox,
  targetOf,
  YOU_ZOOM,
  zoomAt,
  type Pin,
  type Rect,
  type Size,
  type View,
} from './model'
import { MAP } from './palette'
import { mapPeople } from './people'
import { closeMap, isMapOpen, mapBlocked, openMap, useMap } from './state'

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The city map (M): owns the keys that open and close it, and closes itself when anything else takes the screen. */
export function CityMap() {
  const open = useMap((s) => s.open)
  const phase = useGame((s) => s.phase)

  useEffect(() => {
    // capture phase, so while the map is open no other game key reaches the city under it
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return
      const plainM = e.code === 'KeyM' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey
      if (isMapOpen()) {
        if (e.code === 'KeyM' && e.shiftKey) return // mute still works
        e.stopImmediatePropagation()
        if (e.code === 'Escape') e.preventDefault()
        if (e.repeat) return
        if (e.code === 'Escape') {
          if (useMap.getState().sel) useMap.setState({ sel: null })
          else closeMap()
        } else if (plainM) closeMap()
        return
      }
      if (plainM && !e.repeat && !mapBlocked()) {
        e.preventDefault()
        e.stopImmediatePropagation()
        openMap()
      }
    }
    window.addEventListener('keydown', onKey, true)
    const unsub = useGame.subscribe(() => {
      if (isMapOpen() && mapBlocked()) closeMap(false)
    })
    const unsubNet = useNet.subscribe((s) => {
      if (s.status === 'replaced' && isMapOpen()) closeMap(false)
    })
    return () => {
      window.removeEventListener('keydown', onKey, true)
      unsub()
      unsubNet()
    }
  }, [])

  if (!open || phase !== 'play') return null
  return <MapCard />
}

function MapCard() {
  const district = useGame((s) => s.district)
  const sel = useMap((s) => s.sel)
  const online = useNet((s) => s.online)
  const route = useRoute()
  const info = districtInfo(district)
  const geom = useMemo(() => geomOf(district), [district])
  const pins = useMemo(() => pinsOf(mapPlaces(district), geom.portal, geom.walk, walkable, geom.reach), [district, geom])
  const box = useMemo(() => regionBox(geom.walk, pins), [geom, pins])

  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })
  const [view, setView] = useState<View | null>(null)
  const viewRef = useRef<View | null>(null)
  viewRef.current = view
  const wholeDistrictView = useRef(true)
  const lastSize = useRef<Size | null>(null)
  const [landing, setLanding] = useState(true)
  const anim = useRef(0)
  const animationTarget = useRef<View | null>(null)
  const [tick, setTick] = useState(0)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const dragged = useRef(false)

  useLayoutEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])

  const ready = size.w > 0 && size.h > 0
  const limits = useMemo(() => limitsFor(box, ready ? size : { w: 1, h: 1 }), [box, size, ready])
  const fit = useMemo(() => clampView(fitView(allBox(geom.walk, pins), ready ? size : { w: 1, h: 1 }), limits), [geom, pins, size, ready, limits])

  /** Stop any move in progress. Cutting the opening zoom short shows the names straight away. */
  const stop = () => {
    cancelAnimationFrame(anim.current)
    animationTarget.current = null
    setLanding(false)
  }

  const animateTo = (to: View, ms: number, done?: () => void) => {
    cancelAnimationFrame(anim.current)
    const from = viewRef.current
    if (!from || reducedMotion()) {
      animationTarget.current = null
      setView(to)
      done?.()
      return
    }
    animationTarget.current = to
    // timed by the clock, not by frames: a slow frame skips ahead instead of stretching the move
    const t0 = performance.now()
    const step = () => {
      // not the frame's own timestamp: a slow frame can start before t0, which would ease backwards past the start
      const t = Math.min(1, Math.max(0, (performance.now() - t0) / ms))
      setView(lerpView(from, to, easeInOut(t)))
      if (t < 1) anim.current = requestAnimationFrame(step)
      else {
        animationTarget.current = null
        done?.()
      }
    }
    anim.current = requestAnimationFrame(step)
  }

  // opening: start close on you, then pull out to the whole district; names stay hidden until it settles
  useEffect(() => {
    if (!ready || viewRef.current) return
    const me = player.pos
    const start = me && !reducedMotion() ? clampView({ cx: me.x, cz: me.z, s: LANDING_ZOOM }, limits) : fit
    viewRef.current = start
    setView(start)
    animateTo(fit, 600, () => setLanding(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  useEffect(() => () => cancelAnimationFrame(anim.current), [])
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 250)
    return () => clearInterval(id)
  }, [])

  // Refit the overview on rotation. Keep the player's chosen pan and zoom otherwise.
  useEffect(() => {
    if (!ready) return
    const previous = lastSize.current
    lastSize.current = size
    if (!viewRef.current || !previous || (previous.w === size.w && previous.h === size.h)) return
    const desired = animationTarget.current ?? viewRef.current
    stop()
    setView(wholeDistrictView.current ? fit : clampView(desired, limits))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, limits, ready, size])

  // the board: the district, painted only when the view moves
  useEffect(() => {
    const c = canvas.current
    if (!c || !view || !ready) return
    const dpr = sizeCanvas(c, size.w, size.h)
    const ctx = c.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = MAP.VOID
    ctx.fillRect(0, 0, c.width, c.height)
    const k = view.s * dpr
    paintMap(ctx, geom, { a: k, b: 0, c: 0, d: k, e: (size.w / 2 - view.cx * view.s) * dpr, f: (size.h / 2 - view.cz * view.s) * dpr }, k, dpr)
  }, [geom, view, size, ready])

  // over it, on every tick: the route and your light cone
  useEffect(() => {
    const c = overlay.current
    if (!c || !view || !ready) return
    const dpr = sizeCanvas(c, size.w, size.h)
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    const sx = (x: number) => (x - view.cx) * view.s + size.w / 2
    const sy = (z: number) => (z - view.cz) * view.s + size.h / 2
    if (route.target && route.points.length > 1) {
      ctx.strokeStyle = MAP.ROUTE
      ctx.lineWidth = 3
      ctx.lineCap = 'round'
      ctx.setLineDash([2, 7])
      ctx.beginPath()
      route.points.forEach(([x, z], i) => (i ? ctx.lineTo(sx(x), sy(z)) : ctx.moveTo(sx(x), sy(z))))
      ctx.stroke()
      ctx.setLineDash([])
    }
    const me = player.pos
    if (me) {
      const x = sx(me.x)
      const y = sy(me.z)
      const a = Math.atan2(-Math.cos(look.yaw), -Math.sin(look.yaw))
      const cone = ctx.createRadialGradient(x, y, 4, x, y, 64)
      cone.addColorStop(0, MAP.CONE)
      cone.addColorStop(1, MAP.CONE_END)
      ctx.fillStyle = cone
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.arc(x, y, 64, a - 0.5, a + 0.5)
      ctx.closePath()
      ctx.fill()
    }
  }, [view, size, ready, tick, route])

  const layout = useMemo(() => {
    // Hidden labels would otherwise rebuild and steal clicks throughout the opening zoom.
    if (landing || !view || !ready) return []
    const me = player.pos
    const [mx, my] = me ? [(me.x - view.cx) * view.s + size.w / 2, (me.z - view.cz) * view.s + size.h / 2] : [-99, -99]
    // the zoom buttons, the credit and your arrow stay uncovered
    const keepOut: Rect[] = [
      [size.w - 66, 8, size.w, 196],
      [size.w - 220, size.h - 28, size.w, size.h],
      [mx - 13, my - 13, mx + 13, my + 13],
    ]
    return layoutPins(pins, view, size, limits, keepOut)
  }, [landing, pins, view, size, ready, limits])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const people = useMemo(() => mapPeople(), [tick, district])

  const zoomBy = (k: number) => {
    const v = viewRef.current
    stop()
    if (v) {
      wholeDistrictView.current = false
      animateTo(clampView({ ...v, s: v.s * k }, limits), 260)
    }
  }
  const zoomAround = (k: number, px: number, py: number) => {
    const v = viewRef.current
    if (!v) return
    wholeDistrictView.current = false
    stop()
    setView(zoomAt(v, k, px, py, size, limits))
  }

  useEffect(() => {
    const el = stage.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAround(Math.exp(-0.0016 * e.deltaY), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    // the tools and the card are buttons only; a press on a pin may still become a drag
    if (target.closest('.map-tools, .map-sel, .map-credit')) return
    dragged.current = false
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    // on the board itself, take the pointer now; on a pin, only once it moves (so a tap still clicks the pin)
    if (!target.closest('button')) e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const ps = pointers.current
    const prev = ps.get(e.pointerId)
    const v = viewRef.current
    if (!prev || !v) return
    if (ps.size === 2) {
      const other = [...ps.entries()].find(([id]) => id !== e.pointerId)![1]
      const before = Math.hypot(prev.x - other.x, prev.y - other.y)
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
      const r = stage.current!.getBoundingClientRect()
      if (before > 0) zoomAround(after / before, (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top)
      dragged.current = true
    } else {
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      if (Math.abs(dx) + Math.abs(dy) > 2 && !dragged.current) {
        dragged.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      wholeDistrictView.current = false
      stop()
      setView(panBy(v, dx, dy, limits))
    }
    ps.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const was = pointers.current.delete(e.pointerId)
    if (was && !dragged.current && !(e.target as HTMLElement).closest('button')) useMap.setState({ sel: null })
  }

  const pick = (s: NonNullable<ReturnType<typeof useMap.getState>['sel']>, detail: number) => {
    if (detail === 0 || !dragged.current) useMap.setState({ sel: s })
  }

  const toScreenX = (x: number) => (view ? (x - view.cx) * view.s + size.w / 2 : 0)
  const toScreenY = (z: number) => (view ? (z - view.cz) * view.s + size.h / 2 : 0)
  const me = player.pos
  const liveHere = (id: DistrictId) => Object.values(online).filter((d) => d === id).length
  const elsewhere = DISTRICTS.filter((d) => d.built && d.id !== district)
  const selPin = sel?.kind === 'pin' ? pins.find((p) => p.id === sel.id) : undefined

  return (
    <dialog
      ref={dialog}
      aria-label={`Map · ${info.name}`}
      className="map-ov"
      onClose={(e) => { if (!e.currentTarget.open) closeMap(false) }}
      onCancel={(e) => {
        e.preventDefault()
        if (sel) useMap.setState({ sel: null })
        else closeMap()
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeMap()
      }}
    >
      <section className="map-card">
        <header className="map-head">
          <span className="cr-tag slant">
            <span className="unslant">MAP</span>
          </span>
          <h2 className="map-title">{info.title}</h2>
          <ul className="map-legend" aria-label="Legend">
            <li>
              <i className="map-you-i" /> YOU
            </li>
            <li>
              <i style={{ background: MAP.LIVE }} /> LIVE{liveHere(district) ? ` · ${liveHere(district)}` : ''}
            </li>
            <li>
              <i style={{ background: MAP.CONNECTED }} /> CONNECTED
            </li>
          </ul>
          <button className="map-close" onClick={() => closeMap()} aria-label="Close the map">
            <span className="keycap keycap--wide">ESC</span>
          </button>
        </header>

        <div
          className={`map-stage${landing ? ' map-stage--landing' : ''}`}
          ref={stage}
          data-landing={landing ? '' : undefined}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <canvas ref={canvas} className="map-canvas" style={{ width: size.w, height: size.h }} />
          <canvas ref={overlay} className="map-canvas" style={{ width: size.w, height: size.h }} />
          {view && (
            <>
              <div className="map-names">
                {/* lowest rank first in the DOM, so the portal and landmarks sit on top */}
                {[...layout].reverse().map((item) => {
                  const { pin, sx, sy, side, dx } = item
                  return (
                    <button
                      key={pin.id}
                      className={`map-place map-place--${pin.kind}${side ? ` map-place--${side}` : ' map-place--dot'}${pin.walkable ? '' : ' map-place--away'}${selPin?.id === pin.id ? ' map-place--on' : ''}`}
                      style={{ left: sx, top: sy }}
                      onClick={(e) => {
                        if (!e.detail || e.target instanceof HTMLSpanElement) return pick({ kind: 'pin', id: pin.id }, e.detail)
                        const r = e.currentTarget.getBoundingClientRect()
                        const x = sx + (e.clientX - r.left - r.width / 2) * (e.currentTarget.offsetWidth / r.width)
                        const y = sy + (e.clientY - r.top - r.height / 2) * (e.currentTarget.offsetHeight / r.height)
                        const selected = pinAtPointer(layout, item, x, y)
                        pick({ kind: 'pin', id: selected.id }, e.detail)
                      }}
                      title={pin.label}
                      aria-label={pin.label}
                    >
                      <i />
                      {side && <span style={{ '--dx': `${dx}px` } as CSSProperties}>{pin.label}</span>}
                    </button>
                  )
                })}
              </div>
              {route.target && route.at && <span className="map-target" style={{ left: toScreenX(route.at[0]), top: toScreenY(route.at[1]) }} />}
              {people.map((p) => (
                <button
                  key={p.id}
                  className={`map-person${p.live && p.conn ? ' map-person--both' : ''}`}
                  style={{ left: toScreenX(p.x), top: toScreenY(p.z), background: p.live ? MAP.LIVE : MAP.CONNECTED }}
                  onClick={(e) => pick({ kind: 'person', id: p.id }, e.detail)}
                  aria-label={getPeople().find((x) => x.id === p.id)?.name ?? 'Someone'}
                />
              ))}
              {me && (
                <>
                  <span className="map-ping" style={{ left: toScreenX(me.x), top: toScreenY(me.z) }} />
                  <span
                    className="map-you"
                    style={{ left: toScreenX(me.x), top: toScreenY(me.z), transform: `translate(-50%, -50%) rotate(${Math.PI - player.facing}rad)` }}
                  />
                </>
              )}
            </>
          )}
          <div className="map-tools">
            <button className="map-tool" onClick={() => zoomBy(1.5)} aria-label="Zoom in">
              +
            </button>
            <button className="map-tool" onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out">
              −
            </button>
            <button
              className="map-tool map-tool--word"
              onClick={() => {
                wholeDistrictView.current = true
                stop()
                animateTo(fit, 520)
              }}
              aria-label="The whole district"
            >
              ALL
            </button>
            <button
              className="map-tool map-tool--word"
              onClick={() => {
                const v = viewRef.current
                stop()
                if (me && v) {
                  wholeDistrictView.current = false
                  animateTo(clampView({ cx: me.x, cz: me.z, s: Math.max(v.s, YOU_ZOOM) }, limits), 520)
                }
              }}
              aria-label="Centre on you"
            >
              YOU
            </button>
          </div>
          <div className="map-vignette" aria-hidden />
          <a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            Map data © OpenStreetMap contributors
          </a>
          {selPin && <PinCard pin={selPin} />}
          {sel?.kind === 'person' && <PersonCard id={sel.id} />}
        </div>

        {elsewhere.length > 0 && (
          <footer className="map-foot">
            <span className="map-foot-k">ELSEWHERE IN THE CITY</span>
            {elsewhere.map((d) => (
              <button key={d.id} className="map-district slant" onClick={() => walk({ kind: 'portal', to: d.id })}>
                <span className="unslant">
                  {d.title}
                  {liveHere(d.id) > 0 && <em>· {liveHere(d.id)} LIVE</em>}
                </span>
              </button>
            ))}
            <span className="map-foot-hint">through the portal</span>
          </footer>
        )}
      </section>
    </dialog>
  )
}

/** WALK TO: close the map and start the trip. */
function walk(t: TravelTarget) {
  closeMap()
  goTo(t)
}

function PinCard({ pin }: { pin: Pin }) {
  const me = player.pos
  const target = targetOf(pin)
  const d = me ? Math.round(Math.hypot(pin.x - me.x, pin.z - me.z)) : null
  const sub = pin.kind === 'portal' ? 'Travel to another district' : !pin.walkable ? 'Outside the walkable area' : d !== null ? `${d} m away` : ''
  return (
    <div className="map-sel slant">
      <div className="unslant map-sel-in">
        <div>
          <div className="map-sel-name">{pin.label}</div>
          <div className="map-sel-sub">{sub}</div>
        </div>
        {target && (
          <button className="btn-primary slant map-go" autoFocus onClick={() => walk(target)}>
            <span className="unslant">WALK TO ▸</span>
          </button>
        )}
      </div>
    </div>
  )
}

function PersonCard({ id }: { id: string }) {
  const p = getPeople().find((x) => x.id === id)
  if (!p) return null
  const goal = activeStatus(p.status)
  return (
    <div className="map-sel slant">
      <div className="unslant map-sel-in">
        <div>
          <div className="map-sel-name">{p.name}</div>
          <div className="map-sel-sub">{p.role}</div>
          {goal && (
            <div className="map-sel-goal">
              {goal.emoji && <span className="map-sel-goal-e">{goal.emoji}</span>}
              {goal.text}
            </div>
          )}
        </div>
        <div className="map-sel-acts">
          <button
            className="pp-btn slant"
            onClick={() => {
              closeMap(false)
              useGame.getState().openProfile(id)
            }}
          >
            <span className="unslant">SAY HI</span>
          </button>
          <button className="btn-primary slant map-go" autoFocus onClick={() => walk({ kind: 'person', id })}>
            <span className="unslant">WALK TO ▸</span>
          </button>
        </div>
      </div>
    </div>
  )
}
