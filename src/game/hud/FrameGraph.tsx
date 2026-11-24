'use client'

import * as THREE from 'three'
import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGame } from '../store'
import { player } from '../people/bodies'
import { isTablet, isTouch, profile, useQuality } from '../device'

/**
 * Renderer counters (?debug, ?perf or ?budget; see rendererCounters in device.ts). Also window.__renderStats, so
 * scripts/shot.mjs can tell when the scene and the camera have settled over frames that were actually drawn.
 * calls..frames come from the last frame (shadow passes included); objects..lights come from a scene walk every
 * 500 ms, so the panel doesn't add the cost it reports. Add keys, never rename them: capture scripts read them.
 */
export const renderStats = {
  calls: 0,
  tris: 0,
  geos: 0,
  textures: 0,
  progs: 0,
  cam: [0, 0, 0],
  frames: 0,
  lines: 0,
  points: 0,
  objects: 0,
  meshes: 0,
  meshesInView: 0,
  skinned: 0,
  lights: 0,
  width: 0,
  height: 0,
  gpu: '',
}

/**
 * window.__budget. The game draws every display refresh (there is no frame cap), so fps reads 1000, the
 * reference sites' value for an uncapped budget, and ?budget=off changes nothing. drawn = frames rendered.
 */
export const frameBudget = { fps: 1000, drawn: 0 }

const SCENE_WALK_MS = 500

/** Mount inside <Canvas>: copies gl.info into renderStats every frame. */
export function RenderStats() {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    gl.info.autoReset = false
    const w = window as unknown as { __renderStats?: typeof renderStats; __budget?: typeof frameBudget }
    w.__renderStats = renderStats
    w.__budget = frameBudget
    const ctx = gl.getContext()
    const info = ctx.getExtension('WEBGL_debug_renderer_info')
    renderStats.gpu = String(ctx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : ctx.RENDERER))

    const frustum = new THREE.Frustum()
    const viewProj = new THREE.Matrix4()
    const walk = () => {
      viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(viewProj)
      let objects = 0
      let meshes = 0
      let inView = 0
      let skinned = 0
      let lights = 0
      scene.traverse((o) => {
        objects++
        if ((o as THREE.Light).isLight && o.visible) lights++
        if (!(o as THREE.Mesh).isMesh) return
        meshes++
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned++
      })
      scene.traverseVisible((o) => {
        if ((o as THREE.Mesh).isMesh && (!o.frustumCulled || frustum.intersectsObject(o))) inView++
      })
      Object.assign(renderStats, { objects, meshes, meshesInView: inView, skinned, lights })
      renderStats.width = gl.domElement.width
      renderStats.height = gl.domElement.height
    }
    const id = window.setInterval(walk, SCENE_WALK_MS)
    return () => window.clearInterval(id)
  }, [gl, camera, scene])
  // runs before this frame renders, so it reads (then clears) the previous frame's totals
  useFrame(() => {
    const i = gl.info
    renderStats.calls = i.render.calls
    renderStats.tris = i.render.triangles
    renderStats.lines = i.render.lines
    renderStats.points = i.render.points
    renderStats.geos = i.memory.geometries
    renderStats.textures = i.memory.textures
    renderStats.progs = i.programs?.length ?? 0
    camera.position.toArray(renderStats.cam)
    renderStats.frames++
    frameBudget.drawn = renderStats.frames
    i.reset()
  })
  return null
}

// ?debug only. Top: the last ~3 s of frames as bars (red = a hitch over 50 ms).
// Bottom: average fps in 4 s buckets over the last 2 minutes — a slow sag there is
// the phone heating up and throttling; isolated red bars are stalls (shader compiles,
// texture uploads).

const W = 240
const H_FRAMES = 44
const H_TREND = 28
const FRAMES = 180
const BUCKET_MS = 4000
const BUCKETS = 30
const HITCH_MS = 50

export function FrameGraph() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [stats, setStats] = useState({ avg: 0, worst: 0, hitches: 0, calls: 0, tris: 0, progs: 0 })

  useEffect(() => {
    const cv = ref.current!
    const dpr = window.devicePixelRatio || 1
    cv.width = W * dpr
    cv.height = (H_FRAMES + H_TREND + 4) * dpr
    const g = cv.getContext('2d')!
    g.scale(dpr, dpr)

    const frames = new Float32Array(FRAMES)
    let head = 0
    const trend: number[] = []
    let bucketStart = performance.now()
    let bucketFrames = 0
    const hitchTimes: number[] = []
    let last = performance.now()
    let raf = 0
    let lastStats = 0

    const tick = (now: number) => {
      const dt = now - last
      last = now
      frames[head] = dt
      head = (head + 1) % FRAMES
      bucketFrames++
      if (dt > HITCH_MS && dt < 1000 && document.visibilityState === 'visible') hitchTimes.push(now)
      if (now - bucketStart >= BUCKET_MS) {
        trend.push((bucketFrames * 1000) / (now - bucketStart))
        if (trend.length > BUCKETS) trend.shift()
        bucketStart = now
        bucketFrames = 0
      }

      g.clearRect(0, 0, W, H_FRAMES + H_TREND + 4)
      // frame bars: 16.7 ms = 1/3 height, 50 ms = full
      g.fillStyle = 'rgba(255,255,255,0.12)'
      g.fillRect(0, H_FRAMES - H_FRAMES / 3, W, 1)
      const bw = W / FRAMES
      for (let i = 0; i < FRAMES; i++) {
        const v = frames[(head + i) % FRAMES]
        const h = Math.min(H_FRAMES, (v / HITCH_MS) * H_FRAMES)
        g.fillStyle = v > HITCH_MS ? '#E5484D' : v > 20 ? '#FFB020' : '#5BD18B'
        g.fillRect(i * bw, H_FRAMES - h, Math.max(1, bw - 0.3), h)
      }
      // fps trend: 0..60 fps
      const ty = H_FRAMES + 4
      g.fillStyle = 'rgba(255,255,255,0.08)'
      g.fillRect(0, ty, W, H_TREND)
      g.strokeStyle = '#FFB020'
      g.lineWidth = 1.5
      g.beginPath()
      trend.forEach((f, i) => {
        const x = (i / (BUCKETS - 1)) * W
        const y = ty + H_TREND - (Math.min(f, 60) / 60) * H_TREND
        i ? g.lineTo(x, y) : g.moveTo(x, y)
      })
      g.stroke()

      if (now - lastStats > 500) {
        lastStats = now
        while (hitchTimes.length && now - hitchTimes[0] > 60000) hitchTimes.shift()
        let sum = 0
        let worst = 0
        for (const v of frames) if (v < 1000) worst = Math.max(worst, v)
        // ignore pauses over 1 s (screenshots, app switching) — they aren't render cost
        let n = 0
        sum = 0
        for (const v of frames) if (v > 0 && v < 1000) (sum += v), n++
        setStats({
          avg: Math.round((n * 1000) / Math.max(1, sum)),
          worst: Math.round(worst),
          hitches: hitchTimes.length,
          calls: renderStats.calls,
          tris: renderStats.tris,
          progs: renderStats.progs,
        })
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="frame-graph">
      <canvas ref={ref} style={{ width: W, height: H_FRAMES + H_TREND + 4 }} />
      <div>
        {stats.avg} FPS · WORST {stats.worst} MS · {stats.hitches} HITCHES/MIN
      </div>
      <div>
        {stats.calls} DRAWS · {(stats.tris / 1e6).toFixed(2)}M TRIS · {stats.progs} SHADERS
      </div>
    </div>
  )
}

/** localStorage: '1' while the STATS panel is open. Folded by default, so ?debug captures (shot.mjs) stay clear. */
const STATS_KEY = 'pos.debugStats'
const n = (v: number) => v.toLocaleString('en-US')

function statsRows(): [string, [string, string][]][] {
  const r = renderStats
  const q = useQuality.getState()
  const p = profile(q.level)
  const g = useGame.getState()
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize
  return [
    [
      'BUDGET',
      [
        ['target', 'EVERY REFRESH (NO CAP)'],
        ['frames drawn', n(frameBudget.drawn)],
      ],
    ],
    [
      'RENDER',
      [
        ['draw calls', n(r.calls)],
        ['triangles', `${(r.tris / 1e6).toFixed(2)} M`],
        ['lines · points', `${n(r.lines)} · ${n(r.points)}`],
        ['geometries', n(r.geos)],
        ['textures', n(r.textures)],
        ['shaders', n(r.progs)],
        ['scene objects', n(r.objects)],
        ['meshes (in view)', `${n(r.meshes)} (${n(r.meshesInView)})`],
        ['skinned · lights', `${n(r.skinned)} · ${n(r.lights)}`],
        ['canvas', `${r.width}×${r.height} · ${((r.width * r.height) / 1e6).toFixed(1)} MP`],
        ['gpu', r.gpu.slice(0, 48)],
      ],
    ],
    [
      'QUALITY',
      [
        ['device', isTablet ? 'TABLET' : isTouch ? 'PHONE' : 'DESKTOP'],
        ['level', `Q${q.level}${q.locked ? ' · LOCKED' : ''}`],
        ['monitor', `${q.fps} FPS`],
        ['dpr', p.dpr.toFixed(2)],
        ['js heap', heap ? `${Math.round(heap / 1048576)} MB` : '—'],
      ],
    ],
    [
      'CITY',
      [
        ['district', g.district],
        ['phase', g.phase],
        ['position', player.pos ? player.pos.toArray().map((v) => v.toFixed(1)).join(', ') : '—'],
      ],
    ],
  ]
}

/** The STATS panel under the frame graph (?debug): folded or open, remembered on this device. */
export function DebugStats() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(STATS_KEY) === '1'
    } catch {
      return false
    }
  })
  const [rows, setRows] = useState(statsRows)
  useEffect(() => {
    if (!open) return
    const id = window.setInterval(() => setRows(statsRows()), SCENE_WALK_MS)
    return () => window.clearInterval(id)
  }, [open])
  const toggle = () =>
    setOpen((was) => {
      try {
        localStorage.setItem(STATS_KEY, was ? '0' : '1')
      } catch {}
      return !was
    })
  return (
    <div className="dbg">
      <button className="dbg-fold" onClick={toggle} onTouchStart={(e) => e.stopPropagation()} aria-expanded={open}>
        STATS {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="dbg-grid">
          {rows.map(([title, items]) => (
            <section key={title} className="dbg-sec">
              <h4>{title}</h4>
              {items.map(([k, v]) => (
                <div key={k} className="dbg-row">
                  <span>{k}</span>
                  <b>{v}</b>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
