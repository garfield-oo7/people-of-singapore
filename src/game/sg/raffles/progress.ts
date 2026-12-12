import * as THREE from 'three'
import { R } from './palette'

// Progress and Advancement. Sweep narrow strips along the spiral, including around
// the opening. Triangulating a flat outline first cuts chords across its hollow core.
const sweep = 7.35
const eye = 0.933
const halfWidth = 0.026
const middle = 0.54

function point(t: number, v: number, outer: boolean, height: number) {
  const bottom = 0.715 * (Math.max(0, t - 0.34) / 0.66) ** 1.42
  const top = 0.41 - 0.105 * Math.sin(Math.PI * t) + 0.59 * t ** 2
  const y = height * (bottom + v * (top - bottom))
  const radius = 1.93 + 0.58 * Math.min(y / 3, 1) - (outer ? 0 : 0.19)
  const angle = t * sweep - 0.49
  return [-radius * Math.sin(angle), y, radius * Math.cos(angle)]
}

export function progressRibbon(height: number) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = []
  function vertex(t: number, v: number, outer: boolean) {
    positions.push(...point(t, v, outer, height))
    uv.push(t, v)
    return positions.length / 3 - 1
  }
  function quad(a: number, b: number, c: number, d: number) {
    if (a !== b && b !== c) indices.push(a, b, c)
    if (a !== d && c !== d) indices.push(a, c, d)
  }
  // Separate rim vertices keep a sharp lip while each bronze face shades smoothly.
  function rim(t: number, v: number) {
    return [vertex(t, v, true), vertex(t, v, false)]
  }
  function column(t: number, gap: number) {
    const lo = middle - gap, hi = middle + gap
    function face(outer: boolean) {
      const lower = vertex(t, lo, outer)
      return [vertex(t, 0, outer), lower, gap ? vertex(t, hi, outer) : lower, vertex(t, 1, outer)]
    }
    return { outer: face(true), inner: face(false), rims: [rim(t, 0), rim(t, lo), rim(t, hi), rim(t, 1)] }
  }
  let previous = column(0, 0)
  function strip(t: number, gap = 0, cut = false) {
    const next = column(t, gap)
    for (let j = 0; j < 3; j++) {
      if (cut && j === 1) continue
      const a = previous.outer, b = next.outer, c = previous.inner, d = next.inner
      quad(a[j], a[j+1], b[j+1], b[j])
      quad(c[j], d[j], d[j+1], c[j+1])
    }
    for (const j of cut ? [0, 1, 2, 3] : [0, 3]) {
      const [a, b] = previous.rims[j], [c, d] = next.rims[j]
      if (j % 2 === 0) quad(a, c, d, b)
      else quad(a, b, d, c)
    }
    previous = next
  }
  for (let i = 1; i <= 88; i++) strip((eye - halfWidth) * i / 88)
  for (let i = 1; i <= 18; i++) {
    const angle = i * Math.PI / 18
    strip(eye - halfWidth * Math.cos(angle), i === 18 ? 0 : 0.193 * Math.sin(angle), true)
  }
  for (let i = 1; i <= 5; i++) strip(eye + halfWidth + (1 - eye - halfWidth) * i / 5)
  for (const t of [0, 1]) {
    const [a, b] = rim(t, 0), [c, d] = rim(t, 1)
    if (t === 0) quad(a, b, d, c)
    else quad(a, c, d, b)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// The lower bronze tells the story of the port. Draw its relief once into a
// small texture in unrolled coordinates, so the details follow the curl.
export function bronzeSurface() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 192
  const c = canvas.getContext('2d')!
  let seed = 1989
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
  c.fillStyle = R.PATINA
  c.fillRect(0, 0, 1024, 192)
  for (const size of [22, 7, 2]) {
    c.globalAlpha = 0.18
    for (let i = 0; i < 360000 / (size * size); i++) {
      c.fillStyle = random() < 0.5 ? R.BRONZE_LIGHT : R.BRONZE_DARK
      c.fillRect(random() * 1024, random() * 192, size, size)
    }
  }
  c.globalAlpha = 1
  c.strokeStyle = R.BRONZE_LIGHT
  c.shadowColor = R.BRONZE_DARK
  c.shadowOffsetX = 1.5
  c.shadowOffsetY = 2
  const line = (...pts: number[]) => {
    c.beginPath()
    c.moveTo(pts[0], pts[1])
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i+1])
    c.stroke()
  }
  for (let x = 4; x < 215; x += 26) {
    const y = 34 + random() * 15
    c.strokeRect(x, y, 26, 64)
    line(x-2,y,x+13,y-9,x+28,y)
    line(x-2,y+32,x+28,y+32)
    for (let k = 0; k < 3; k++) c.strokeRect(x+3+7*k, y+6, 5, 20)
    for (const dx of [3, 14]) c.strokeRect(x+dx, y+39, 9, 25)
  }
  for (const x of [12, 85, 161]) {
    for (const dx of [8, 30]) {
      c.beginPath()
      c.arc(x+dx, 176, 9, 0, Math.PI*2)
      c.stroke()
    }
    line(x,160,x+38,160,x+32,173,x+5,173,x,160,x+8,137,x+29,137,x+38,160)
    line(x+35,165,x+53,158,x+54,143,x+54,167,x+49,184)
    line(x+54,167,x+62,183)
    c.strokeRect(x+51,136,6,7)
  }
  for (const x of [239, 319]) {
    line(x,151,x+32,158,x+76,148,x+61,173,x+15,173,x,151)
    for (const [dx,y] of [[14,72],[36,28]]) {
      line(x+dx,155,x+dx,y,x+dx+19,y+22,x+dx+22,132,x+dx,140)
      for (let v = y+25; v < 132; v += 12) line(x+dx,v,x+dx+19,v+3)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}
