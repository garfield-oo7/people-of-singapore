import { describe, expect, it } from 'vitest'
import type { MapPlace } from '../travel/target'
import { FIXTURE_PLACES } from './fixtures'
import type { WalkRect } from '../../../shared/net/config'
import {
  allBox,
  clampView,
  easeInOut,
  lerpView,
  fitView,
  inRect,
  labelRect,
  labelWidth,
  layoutPins,
  pinAtPointer,
  limitsFor,
  MAX_ZOOM,
  northOnMinimap,
  onMinimap,
  pinsOf as projectPins,
  regionBox,
  REACH,
  targetOf,
  toEdge,
  toScreen,
  toWorld,
  zoomAt,
  type Limits,
  type Pin,
  type PinLayout,
  type Size,
  type View,
} from './model'

const SIZE: Size = { w: 1000, h: 700 }
const place = (id: string, x: number, z: number, rank = 5, name = id.toUpperCase()): MapPlace => ({ id, district: 'raffles', name, kind: 'office', x, z, rank })
const PORTAL = { x: -20, z: 39 }
const square = (h: number): WalkRect => ({ minX: -h, maxX: h, minZ: -h, maxZ: h })
const SQ = square(46)
// These fixtures have open ground everywhere inside their synthetic window.
const pinsOf = (places: readonly MapPlace[], portal: typeof PORTAL, walk: WalkRect) =>
  projectPins(places, portal, walk, p => inRect(walk, p.x, p.z))
/** The shape the windows are growing to: off-centre and taller than wide. */
const TALL: WalkRect = { minX: -60, maxX: 126, minZ: -220, maxZ: 76 }

const rects = (ls: PinLayout[]) =>
  ls.filter((l) => l.side).map((l) => labelRect(l.side!, l.sx, l.sy, labelWidth(l.pin.label), SIZE, l.pin.kind).r)
const anyOverlap = (rs: number[][]) => rs.some((a, i) => rs.some((b, j) => i < j && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]))

describe('walkable window', () => {
  it('counts the edge of the window as walkable and a step past it as not', () => {
    expect(inRect(SQ, 46, -46)).toBe(true)
    expect(inRect(SQ, 46.1, 0)).toBe(false)
    expect(inRect(TALL, 120, -200)).toBe(true)
    expect(inRect(TALL, -61, 0)).toBe(false)
  })

  it('marks places outside the window not walkable and drops places past the reach', () => {
    const pins = pinsOf([place('in', 10, 10), place('out', 80, 0), place('far', 46 + REACH + 1, 0)], PORTAL, SQ)
    expect(pins.map((p) => [p.id, p.walkable])).toEqual([
      ['portal', true],
      ['in', true],
      ['out', false],
    ])
    // the same place is walkable once an off-centre window takes it in
    expect(pinsOf([place('out', 80, 0)], PORTAL, TALL)[1].walkable).toBe(true)
  })

  it('walks to a place inside the window and the portal, never to a place outside it', () => {
    const [portal, inside, outside] = pinsOf([place('in', 10, 10), place('out', 80, 0)], PORTAL, SQ)
    expect(targetOf(portal)).toEqual({ kind: 'portal' })
    expect(targetOf(inside)).toEqual({ kind: 'place', place: inside.place })
    expect(targetOf(outside)).toBeNull()
  })

  it('makes the whole-district box cover the window and every pin', () => {
    for (const w of [SQ, TALL]) {
      const b = regionBox(w, pinsOf([place('a', 120, -90)], PORTAL, w))
      expect(b.x0).toBeLessThanOrEqual(w.minX)
      expect(b.x1).toBeGreaterThanOrEqual(Math.max(w.maxX, 120))
      expect(b.z0).toBeLessThanOrEqual(Math.min(w.minZ, -90))
      expect(b.z1).toBeGreaterThanOrEqual(w.maxZ)
    }
  })

  it('frames a featured landmark outside the walking window and leaves smaller places to pan and zoom', () => {
    const building: MapPlace = { ...place('building', 110, 0, 120), featured: true }
    const shop = place('shop', 130, 0)
    const pins = pinsOf([building, shop], PORTAL, SQ)
    const view = allBox(SQ, pins)
    expect(view.x1).toBeGreaterThan(building.x)
    expect(view.x1).toBeLessThan(shop.x)
  })
})

describe('zoom and pan', () => {
  const box = regionBox(SQ, pinsOf([], PORTAL, SQ))
  const l: Limits = limitsFor(box, SIZE)

  it('fits the whole district on the stage, today and once the window grows', () => {
    for (const w of [SQ, TALL]) {
      const b = regionBox(w, pinsOf([], PORTAL, w))
      for (const size of [SIZE, { w: 362, h: 560 }]) {
        const v = fitView(b, size)
        const [x0, y0] = toScreen(v, size, b.x0, b.z0)
        const [x1, y1] = toScreen(v, size, b.x1, b.z1)
        expect(Math.min(x0, y0)).toBeGreaterThanOrEqual(0)
        expect(x1).toBeLessThanOrEqual(size.w)
        expect(y1).toBeLessThanOrEqual(size.h)
        // and the zoom limits still reach from the whole district in to street level
        const lim = limitsFor(b, size)
        expect(lim.min).toBeLessThan(v.s)
        expect(lim.max).toBe(MAX_ZOOM)
      }
    }
  })

  it('stops zooming in at MAX_ZOOM and out a little past the whole district', () => {
    let v: View = fitView(box, SIZE)
    for (let i = 0; i < 40; i++) v = zoomAt(v, 1.5, 500, 350, SIZE, l)
    expect(v.s).toBe(MAX_ZOOM)
    for (let i = 0; i < 40; i++) v = zoomAt(v, 1 / 1.5, 500, 350, SIZE, l)
    expect(v.s).toBeCloseTo(0.85 * fitView(box, SIZE).s)
  })

  it('keeps the world point under the cursor still while zooming', () => {
    const v = fitView(box, SIZE)
    const before = toWorld(v, SIZE, 300, 200)
    const after = toWorld(zoomAt(v, 1.5, 300, 200, SIZE, l), SIZE, 300, 200)
    expect(after[0]).toBeCloseTo(before[0])
    expect(after[1]).toBeCloseTo(before[1])
  })

  it('never eases past the start or the end, so a late or early frame keeps the zoom finite', () => {
    const a: View = { cx: 0, cz: 0, s: 7 }
    const b: View = { cx: 10, cz: 5, s: 2 }
    for (const t of [-10, -0.1, 0, 0.5, 1, 1.4, 50]) {
      const v = lerpView(a, b, easeInOut(t))
      expect(Number.isFinite(v.s) && v.s > 2 - 1e-9 && v.s < 7 + 1e-9).toBe(true)
    }
  })

  it('never pans the centre past the edge of the district', () => {
    const v = clampView({ cx: 5000, cz: -5000, s: 3 }, l)
    expect(v.cx).toBe(box.x1)
    expect(v.cz).toBe(box.z0)
  })
})

describe('labels', () => {
  const box = regionBox(SQ, pinsOf([], PORTAL, SQ))
  const l = limitsFor(box, SIZE)
  const close: View = { cx: 0, cz: 0, s: l.max }

  it('selects the nearest overlapping dot, keeping the hit button at the midpoint', () => {
    const [a, b] = pinsOf([place('a', 0, 0), place('b', 1, 1)], PORTAL, SQ)
    const first: PinLayout = { pin: a, sx: 100, sy: 50, side: null, dx: 0 }
    const second: PinLayout = { ...first, pin: b, sx: 108 }
    expect(pinAtPointer([first, second], second, 101, 50)).toBe(a)
    expect(pinAtPointer([first, second], second, 104, 50)).toBe(b)
  })

  it('gives the portal its name first, then the highest rank', () => {
    const pins = pinsOf([place('low', -20, 39, 1), place('high', -20, 39, 9)], PORTAL, SQ)
    const ls = layoutPins(pins, { ...close, cx: PORTAL.x, cz: PORTAL.z }, SIZE, l)
    expect(ls[0].pin.id).toBe('portal')
    expect(ls[0].side).toBe('up')
    expect(ls.find((x) => x.pin.id === 'high')!.side).toBe('down')
  })

  it('drops a name that would overlap to a bare dot, and never overlaps two names', () => {
    const crowd = Array.from({ length: 8 }, (_, i) => place(`p${i}`, 5, 5, 8 - i, `A VERY LONG PLACE NAME ${i}`))
    const ls = layoutPins(pinsOf(crowd, PORTAL, SQ), close, SIZE, l)
    const dots = ls.filter((x) => x.pin.kind !== 'portal' && !x.side)
    const named = ls.filter((x) => x.pin.kind !== 'portal' && x.side)
    expect(dots.length).toBeGreaterThan(0)
    expect(named.map((x) => x.pin.id)).toContain('p0')
    expect(Math.min(...named.map((x) => x.pin.rank))).toBeGreaterThan(Math.max(...dots.map((x) => x.pin.rank)))
    expect(anyOverlap(rects(ls))).toBe(false)
  })

  it('names fewer places zoomed out than zoomed in: rank decides who is named', () => {
    const spread = Array.from({ length: 20 }, (_, i) => place(`p${i}`, -40 + (i % 5) * 20, -40 + Math.floor(i / 5) * 25, i))
    const pins = pinsOf(spread, PORTAL, SQ)
    const named = (v: View) => layoutPins(pins, v, SIZE, l).filter((x) => x.side && x.pin.kind !== 'portal')
    const far = named({ cx: 0, cz: 0, s: l.min })
    const near = named({ cx: 0, cz: 0, s: 6 })
    expect(far.length).toBeLessThan(near.length)
    expect(Math.min(...far.map((x) => x.pin.rank))).toBeGreaterThan(Math.min(...spread.map((p) => p.rank)))
  })

  it('never overlaps names for the fixture districts at any zoom', () => {
    for (const d of ['raffles', 'tanjongpagar'] as const) {
      const pins = pinsOf(FIXTURE_PLACES[d], PORTAL, square(56))
      const b = regionBox(square(56), pins)
      const lim = limitsFor(b, SIZE)
      for (const s of [lim.min, 2, 4, 6, lim.max]) expect(anyOverlap(rects(layoutPins(pins, { ...fitView(b, SIZE), s }, SIZE, lim)))).toBe(false)
    }
  })

  it('never covers the dot of a pin ranked as high as the name', () => {
    const pins = pinsOf([place('a', 0, 0, 1, 'A LONG NAME THAT WOULD COVER'), place('b', 3, -2, 9), place('c', 3, 2, 9)], PORTAL, SQ)
    const ls = layoutPins(pins, close, SIZE, l)
    for (const x of ls.filter((x) => x.side)) {
      const [x0, y0, x1, y1] = labelRect(x.side!, x.sx, x.sy, labelWidth(x.pin.label), SIZE, x.pin.kind).r
      for (const o of ls.filter((o) => o !== x && o.pin.rank >= x.pin.rank)) expect(o.sx + 7 <= x0 || o.sx - 7 >= x1 || o.sy + 7 <= y0 || o.sy - 7 >= y1).toBe(true)
    }
  })

  it('keeps a lower-ranked venue marker clickable beside a promenade label when both fit', () => {
    const pins = pinsOf([place('promenade', 0, 0, 80, 'ONE FULLERTON PROMENADE'), place('jypsy', 0, -20 / close.s, 30)], PORTAL, SQ)
    const layout = layoutPins(pins, close, SIZE, l)
    const promenade = layout.find((item) => item.pin.id === 'promenade')!
    const venue = layout.find((item) => item.pin.id === 'jypsy')!
    expect(promenade.side).not.toBeNull()
    for (const [left, top, right, bottom] of rects(layout.filter((item) => item !== venue))) {
      expect(venue.sx + 7 <= left || venue.sx - 7 >= right ||
        venue.sy + 7 <= top || venue.sy - 7 >= bottom).toBe(true)
    }
  })

  it('names the portal even in a crowd of small places', () => {
    const crowd = Array.from({ length: 40 }, (_, i) => place(`s${i}`, PORTAL.x - 6 + (i % 8) * 1.5, PORTAL.z - 4 + Math.floor(i / 8) * 2, 20))
    const pins = pinsOf(crowd, PORTAL, SQ)
    for (const s of [l.min, 3, l.max]) expect(layoutPins(pins, { cx: PORTAL.x, cz: PORTAL.z, s }, SIZE, l).find((x) => x.pin.kind === 'portal')!.side).not.toBeNull()
  })

  it('leaves the lowest-ranked dots out zoomed right out, and shows every dot zoomed right in', () => {
    const spread = Array.from({ length: 20 }, (_, i) => place(`p${i}`, -40 + (i % 5) * 20, -40 + Math.floor(i / 5) * 25, i))
    const pins = pinsOf(spread, PORTAL, SQ)
    const shown = (s: number) => layoutPins(pins, { cx: 0, cz: 0, s }, SIZE, l).filter((x) => x.pin.kind !== 'portal')
    expect(shown(l.min).length).toBeLessThan(20)
    expect(shown(l.min).every((x) => x.pin.rank >= 5)).toBe(true)
    expect(layoutPins(pins, { cx: 0, cz: 0, s: l.max }, { w: 4000, h: 4000 }, l).filter((x) => x.pin.kind !== 'portal').length).toBe(20)
  })

  it('keeps names off the areas it is told to keep clear', () => {
    const tools: [number, number, number, number] = [SIZE.w - 70, 0, SIZE.w, 200]
    const edge = Array.from({ length: 6 }, (_, i) => place(`e${i}`, 0, 0, 5 + i, `NAME ${i}`))
    const v: View = { cx: -(SIZE.w / 2 - 40) / l.max, cz: (SIZE.h / 2 - 100) / l.max, s: l.max }
    const ls = layoutPins(pinsOf(edge, PORTAL, SQ), v, SIZE, l, [tools])
    for (const x of ls.filter((x) => x.side)) {
      const r = labelRect(x.side!, x.sx, x.sy, labelWidth(x.pin.label), SIZE, x.pin.kind).r
      expect(r[0] < tools[2] && r[2] > tools[0] && r[1] < tools[3] && r[3] > tools[1]).toBe(false)
    }
  })

  it('keeps an up or down name on the stage by sliding it sideways', () => {
    const { r, dx } = labelRect('up', 4, 300, 120, SIZE)
    expect(r[0]).toBeGreaterThanOrEqual(6)
    expect(dx).toBeGreaterThan(0)
  })

  it('leaves out pins that are off the stage', () => {
    const pins: Pin[] = pinsOf([place('a', 0, 0)], PORTAL, SQ)
    const ls = layoutPins(pins, { cx: 140, cz: 140, s: l.max }, SIZE, l)
    expect(ls.find((x) => x.pin.id === 'a')).toBeUndefined()
  })
})

describe('minimap', () => {
  it('puts what is straight ahead at the top', () => {
    for (const yaw of [0, 0.7, -2.1, Math.PI]) {
      const [x, y] = onMinimap(-Math.sin(yaw), -Math.cos(yaw), yaw, 10)
      expect(x).toBeCloseTo(0)
      expect(y).toBeCloseTo(-10)
    }
  })

  it('points N up when you look north, and down when you look south', () => {
    // north is -Z when the district isn't turned; looking north means camera forward (0, -1): yaw 0
    expect(northOnMinimap(0, 0)[1]).toBeCloseTo(-1)
    expect(northOnMinimap(Math.PI, 0)[1]).toBeCloseTo(1)
  })

  it('tilts N by the district turn', () => {
    const r = 0.04906
    const [nx, ny] = northOnMinimap(0, r)
    // local north is (-sin r, -cos r); the minimap at yaw 0 doesn't turn
    expect(nx).toBeCloseTo(-Math.sin(r))
    expect(ny).toBeCloseTo(-Math.cos(r))
  })

  it('clamps a far target to the edge and keeps its direction', () => {
    const e = toEdge(300, 100, 86)
    expect(e.clamped).toBe(true)
    expect(e.x).toBeCloseTo(86)
    expect(e.y / e.x).toBeCloseTo(100 / 300)
    expect(toEdge(10, -20, 86)).toEqual({ x: 10, y: -20, clamped: false })
  })
})
