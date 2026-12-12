'use client'

import './map.css'
import { useEffect, useRef } from 'react'
import { player } from '../people/bodies'
import { look } from '../player/input'
import { useConnect } from '../connect'
import { useNet } from '../net/useNet'
import { useGame } from '../store'
import { useRoute } from '../travel/route'
import { geomOf, type MapGeom } from './data'
import { paintMap, sizeCanvas } from './draw'
import { northOnMinimap, onMinimap, toEdge } from './model'
import { MAP } from './palette'
import { mapPeople } from './people'
import { openMap, useMap } from './state'

/** CSS px across. */
const SIZE = 196
/** px per metre. */
const SCALE = 2.4
/** You sit a little below the middle, so more of what's ahead shows. */
const CX = SIZE / 2
const CY = 114
const EDGE = 86
/** Ground drawn past the walkable window, m: more than the minimap shows from its edge (about 65 m). */
const MARGIN = 70
const MAX_BITMAP_PIXELS = 6_000_000

type Bitmap = { c: HTMLCanvasElement; x0: number; z0: number; w: number; h: number; dpr: number }
// Map geometry lives for the whole session. Retain pixels for just the active district.
let bitmap: (Bitmap & { geom: MapGeom }) | undefined

type Shading = { width: number; height: number; dpr: number; cone: CanvasGradient; vignette: CanvasGradient }
const shading = new WeakMap<CanvasRenderingContext2D, Shading>()

function shadingOf(ctx: CanvasRenderingContext2D, dpr: number): Shading {
  const { width, height } = ctx.canvas
  const cached = shading.get(ctx)
  if (cached?.width === width && cached.height === height && cached.dpr === dpr) return cached

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const cone = ctx.createRadialGradient(CX, CY, 4, CX, CY, 74)
  cone.addColorStop(0, MAP.CONE)
  cone.addColorStop(1, MAP.CONE_END)
  const vignette = ctx.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.32, SIZE / 2, SIZE / 2, SIZE * 0.74)
  vignette.addColorStop(0, MAP.VIGNETTE_END)
  vignette.addColorStop(1, MAP.VIGNETTE)
  const gradients = { width, height, dpr, cone, vignette }
  shading.set(ctx, gradients)
  return gradients
}

/** The district at minimap scale, painted once per district and pixel ratio: each frame only turns and places it. */
function bitmapOf(g: MapGeom, dpr: number): Bitmap {
  if (bitmap?.geom === g && bitmap.dpr === dpr) return bitmap
  if (bitmap) bitmap.c.width = bitmap.c.height = 0
  const { minX, maxX, minZ, maxZ } = g.walk
  const x0 = minX - MARGIN
  const z0 = minZ - MARGIN
  const w = maxX - minX + 2 * MARGIN
  const h = maxZ - minZ + 2 * MARGIN
  const k = Math.min(SCALE * dpr, Math.sqrt(MAX_BITMAP_PIXELS / (w * h)))
  const c = document.createElement('canvas')
  // Round down when rounding up would pass the cap; the edge pixel lost is inside MARGIN.
  const size = Math.ceil(w * k) * Math.ceil(h * k) > MAX_BITMAP_PIXELS ? Math.floor : Math.ceil
  c.width = size(w * k)
  c.height = size(h * k)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = MAP.VOID
  ctx.fillRect(0, 0, c.width, c.height)
  paintMap(ctx, g, { a: k, b: 0, c: 0, d: k, e: -x0 * k, f: -z0 * k }, k, k / SCALE)
  bitmap = { geom: g, c, x0, z0, w, h, dpr }
  return bitmap
}

/** The corner map: turns with your view, shows the route and an arrow to a target off its edge. Click to open the map. */
export function Minimap({ hidden }: { hidden: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const district = useGame((s) => s.district)
  const mapOpen = useMap((s) => s.open)
  const off = hidden || mapOpen

  useEffect(() => {
    const c = canvas.current
    if (!c || off) return
    const dpr = sizeCanvas(c, SIZE, SIZE)
    const ctx = c.getContext('2d')!
    const { cone, vignette } = shadingOf(ctx, dpr)
    const g = geomOf(district)
    const bmp = bitmapOf(g, dpr)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let frame = 0
    let people = mapPeople()
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (++frame % 2) return
      if (frame % 20 === 0) people = mapPeople()
      const me = player.pos
      if (!me) return
      const yaw = look.yaw
      const route = useRoute.getState()

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = MAP.VOID
      ctx.fillRect(0, 0, SIZE, SIZE)
      ctx.save()
      ctx.translate(CX, CY)
      ctx.rotate(yaw)
      ctx.scale(SCALE, SCALE)
      ctx.translate(-me.x, -me.z)
      ctx.drawImage(bmp.c, bmp.x0, bmp.z0, bmp.w, bmp.h)
      if (route.target && route.points.length > 1) {
        ctx.strokeStyle = MAP.ROUTE
        ctx.lineWidth = 2.2 / SCALE
        ctx.setLineDash([1.25, 1.25])
        ctx.beginPath()
        route.points.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)))
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.strokeStyle = MAP.PORTAL
      ctx.lineWidth = 2 / SCALE
      ctx.beginPath()
      ctx.arc(g.portal.x, g.portal.z, 4.2 / SCALE, 0, Math.PI * 2)
      ctx.stroke()
      for (const p of people) {
        ctx.beginPath()
        ctx.arc(p.x, p.z, 1.5, 0, Math.PI * 2)
        ctx.fillStyle = p.live ? MAP.LIVE : MAP.CONNECTED
        ctx.fill()
        ctx.lineWidth = (p.live && p.conn ? 2 : 1.2) / SCALE
        ctx.strokeStyle = p.live && p.conn ? MAP.CONNECTED : MAP.INK
        ctx.stroke()
      }
      ctx.restore()

      // what you're looking at
      ctx.fillStyle = cone
      ctx.beginPath()
      ctx.moveTo(CX, CY)
      ctx.arc(CX, CY, 74, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = vignette
      ctx.fillRect(0, 0, SIZE, SIZE)

      // the trip's target: a pulsing dot, or an arrow on the edge pointing at it
      if (route.target && route.at) {
        const [px, py] = onMinimap(route.at[0] - me.x, route.at[1] - me.z, yaw, SCALE)
        const e = toEdge(px + CX - SIZE / 2, py + CY - SIZE / 2, EDGE)
        ctx.save()
        ctx.translate(SIZE / 2 + e.x, SIZE / 2 + e.y)
        ctx.fillStyle = MAP.ROUTE
        if (e.clamped) {
          // a notched dart, the same shape as your arrow, so its point can't be misread
          ctx.rotate(Math.atan2(e.y, e.x))
          ctx.strokeStyle = MAP.INK
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(9, 0)
          ctx.lineTo(-6, -6.5)
          ctx.lineTo(-2.5, 0)
          ctx.lineTo(-6, 6.5)
          ctx.closePath()
          ctx.stroke()
          ctx.fill()
        } else {
          const t = reduced ? 0 : (performance.now() / 900) % 1
          ctx.strokeStyle = MAP.ROUTE
          ctx.globalAlpha = 1 - t
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(0, 0, 5 + 9 * t, 0, Math.PI * 2)
          ctx.stroke()
          ctx.globalAlpha = 1
          ctx.beginPath()
          ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      // you: the arrow points the way you face (facing f walks (sin f, cos f); the minimap is turned by yaw)
      ctx.save()
      ctx.translate(CX, CY)
      ctx.rotate(yaw - player.facing)
      ctx.fillStyle = MAP.CREAM
      ctx.strokeStyle = MAP.INK
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(0, 9)
      ctx.lineTo(6.5, -6)
      ctx.lineTo(0, -2.5)
      ctx.lineTo(-6.5, -6)
      ctx.closePath()
      ctx.stroke()
      ctx.fill()
      ctx.restore()

      const [nx, ny] = northOnMinimap(yaw, g.rotation)
      const x = SIZE / 2 + 85 * nx
      const y = SIZE / 2 + 85 * ny
      ctx.fillStyle = MAP.INK
      ctx.beginPath()
      ctx.arc(x, y, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = MAP.ROUTE
      ctx.font = '700 11px var(--font-display), sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('N', x, y + 0.5)
    }
    // someone going live or connecting shows at once; their moves are picked up every 20 frames
    const fresh = () => (people = mapPeople())
    const unsubNet = useNet.subscribe(fresh)
    const unsubConn = useConnect.subscribe(fresh)
    draw()
    return () => {
      cancelAnimationFrame(raf)
      unsubNet()
      unsubConn()
    }
  }, [district, off])

  return (
    <div className={`mm-wrap${off ? ' mm-wrap--hidden' : ''}`}>
      <button className="mm" onClick={openMap} onMouseDown={(e) => e.stopPropagation()} aria-label="Open the map (M)">
        <canvas ref={canvas} className="mm-canvas" style={{ width: SIZE, height: SIZE }} />
        <span className="mm-key">
          <span className="keycap">M</span> MAP
        </span>
      </button>
    </div>
  )
}
