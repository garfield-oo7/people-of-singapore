// Paints a district's map onto a 2D canvas: dark land you can't reach, the cream walkable window (its grass and
// road read from the district's own surface(), so the map matches what you walk on), water, buildings with a
// soft shadow, and trees. Shapes are Path2D in local metres, built once per district; a transform places them,
// so the big map stays sharp at every zoom and the minimap can turn.
import { quayOutline } from '../../../shared/net/boatQuay'
import { getDistrict } from '../districts/active'
import { insidePoly, ringArea } from '../sg/field'
import type { Pt } from '../sg/osm'
import type { MapGeom } from './data'
import { MAP } from './palette'

type Layers = {
  ground: Path2D
  roadsOff: [width: number, path: Path2D][]
  footOff: Path2D
  parksOff: Path2D
  walk: Path2D
  walkRoad: Path2D
  walkSand: Path2D
  walkGrass: Path2D
  bridge: Path2D
  water: Path2D
  ripples: Path2D
  bIn: Path2D
  bOut: Path2D
  trees: Path2D
  treesHi: Path2D
}

const ring = (p: Path2D, pts: readonly Pt[]) => {
  pts.forEach(([x, z], i) => (i ? p.lineTo(x, z) : p.moveTo(x, z)))
  p.closePath()
}

/** Walk-window cell for sampling surface(), m: half a metre, coarser once the window is longer than 180 m, so a row is at most 360 samples. */
const cellFor = (w: number, h: number) => Math.max(0.5, Math.max(w, h) / 360)
const TREE_R = 2.3

function build(g: MapGeom): Layers {
  const def = getDistrict(g.id)
  const r = g.reach
  const ground = new Path2D()
  ground.rect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0)

  const byWidth = new Map<number, Path2D>()
  const footOff = new Path2D()
  for (const road of g.roads) {
    const p = road.foot ? footOff : (byWidth.get(Math.round(road.width * 2) / 2) ?? new Path2D())
    if (!road.foot) byWidth.set(Math.round(road.width * 2) / 2, p)
    road.pts.forEach(([x, z], i) => (i ? p.lineTo(x, z) : p.moveTo(x, z)))
  }

  const parksOff = new Path2D()
  const bridge = new Path2D()
  if (g.bridge) ring(bridge, g.bridge)
  const water = new Path2D()
  const ripples = new Path2D()
  for (const a of g.areas) {
    if (a.kind === 'water') {
      ring(water, a.poly)
      // The nonzero fill rule needs opposite winding for islands.
      for (const hole of a.holes ?? []) ring(water, ringArea(hole) * ringArea(a.poly) > 0 ? hole.slice().reverse() : hole)
      // a few ripple marks, the same every time
      let seed = 7
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      const xs = a.poly.map((p) => p[0])
      const zs = a.poly.map((p) => p[1])
      const [x0, x1, z0, z1] = [Math.max(r.x0, Math.min(...xs)), Math.min(r.x1, Math.max(...xs)), Math.max(r.z0, Math.min(...zs)), Math.min(r.z1, Math.max(...zs))]
      const n = Math.max(0, ((x1 - x0) * (z1 - z0)) / 160)
      for (let i = 0; i < n; i++) {
        const x = x0 + rnd() * (x1 - x0)
        const z = z0 + rnd() * (z1 - z0)
        const w = 2.5 + rnd() * 4
        if (!insidePoly(x, z, a.poly) || a.holes?.some(hole => insidePoly(x, z, hole))) continue
        ripples.moveTo(x - w / 2, z)
        ripples.quadraticCurveTo(x, z - 0.9, x + w / 2, z)
      }
    } else ring(parksOff, a.poly)
  }

  // the walkable window, sampled on a grid and merged into runs along each row
  const { minX, maxX, minZ, maxZ } = g.walk
  const walk = new Path2D()
  if (g.id === 'raffles') ring(walk, quayOutline)
  else walk.rect(minX, minZ, maxX - minX, maxZ - minZ)
  const walkRoad = new Path2D()
  const walkGrass = new Path2D()
  const walkSand = new Path2D()
  const fills = { asphalt: walkRoad, grass: walkGrass, sand: walkSand }
  const cell = cellFor(maxX - minX, maxZ - minZ)
  const nx = Math.round((maxX - minX) / cell)
  const nz = Math.round((maxZ - minZ) / cell)
  for (let j = 0; j < nz; j++) {
    const z = minZ + (j + 0.5) * cell
    let run: { kind: keyof typeof fills | 'paved'; from: number } | null = null
    for (let i = 0; i <= nx; i++) {
      const s = i < nx ? def.surface(minX + (i + 0.5) * cell, z) : 'end'
      const kind = s === 'asphalt' || s === 'grass' || s === 'sand' ? s : 'paved'
      if (run && run.kind !== kind) {
        if (run.kind !== 'paved') fills[run.kind].rect(minX + run.from * cell, z - cell / 2, (i - run.from) * cell, cell)
        run = null
      }
      if (!run) run = { kind, from: i }
    }
  }

  const bIn = new Path2D()
  const bOut = new Path2D()
  for (const bl of g.buildings) {
    const p = bl.walk ? bIn : bOut
    ring(p, bl.poly)
    for (const h of bl.holes) ring(p, h)
  }

  const trees = new Path2D()
  const treesHi = new Path2D()
  for (const [x, z] of g.trees) {
    trees.moveTo(x + TREE_R, z)
    trees.arc(x, z, TREE_R, 0, Math.PI * 2)
    treesHi.moveTo(x - 0.6 + 1.3, z - 0.6)
    treesHi.arc(x - 0.6, z - 0.6, 1.3, 0, Math.PI * 2)
  }

  return { ground, bridge, roadsOff: [...byWidth], footOff, parksOff, walk, walkRoad, walkGrass, walkSand, water, ripples, bIn, bOut, trees, treesHi }
}

const layers = new WeakMap<MapGeom, Layers>()
const layersOf = (g: MapGeom) => layers.get(g) ?? (layers.set(g, build(g)), layers.get(g)!)

/**
 * Paint the district. `m` is the canvas transform from local metres to device px; `k` is device px per metre
 * (for hairlines); `dpr` scales the shadows, which canvas doesn't transform.
 */
export function paintMap(ctx: CanvasRenderingContext2D, g: MapGeom, m: DOMMatrix2DInit, k: number, dpr: number) {
  const L = layersOf(g)
  ctx.save()
  ctx.setTransform(m)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.fillStyle = MAP.GROUND_OFF
  ctx.fill(L.ground)
  ctx.strokeStyle = MAP.ROAD_OFF
  for (const [w, p] of L.roadsOff) {
    ctx.lineWidth = w
    ctx.stroke(p)
  }
  ctx.strokeStyle = MAP.FOOT_OFF
  ctx.lineWidth = 2.4
  ctx.stroke(L.footOff)
  ctx.fillStyle = MAP.GRASS_OFF
  ctx.fill(L.parksOff)

  ctx.fillStyle = MAP.WALK
  ctx.fill(L.walk)
  ctx.save()
  ctx.clip(L.walk)
  ctx.fillStyle = MAP.SAND
  ctx.fill(L.walkSand)
  ctx.fillStyle = MAP.WALK_ROAD
  ctx.fill(L.walkRoad)
  ctx.fillStyle = MAP.GRASS
  ctx.fill(L.walkGrass)
  ctx.restore()

  ctx.fillStyle = MAP.WATER
  ctx.fill(L.water)
  ctx.strokeStyle = MAP.RIPPLE
  ctx.lineWidth = 1.4 / k
  ctx.stroke(L.ripples)
  ctx.strokeStyle = MAP.WATER_RIM
  ctx.lineWidth = 1.5 / k
  ctx.stroke(L.water)
  if (g.bridge) {
    ctx.fillStyle = MAP.WALK
    ctx.fill(L.bridge)
  }

  ctx.shadowColor = MAP.SHADOW
  ctx.shadowBlur = 5 * dpr
  ctx.shadowOffsetX = 2 * dpr
  ctx.shadowOffsetY = 3 * dpr
  ctx.fillStyle = MAP.BLDG_OFF
  ctx.fill(L.bOut)
  ctx.fillStyle = MAP.BLDG
  ctx.fill(L.bIn)
  ctx.shadowColor = 'transparent'
  ctx.strokeStyle = MAP.BLDG_EDGE
  ctx.lineWidth = 1 / k
  ctx.stroke(L.bIn)

  ctx.shadowColor = MAP.SHADOW
  ctx.shadowBlur = 3 * dpr
  ctx.fillStyle = MAP.TREE
  ctx.fill(L.trees)
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = MAP.TREE_HI
  ctx.fill(L.treesHi)

  ctx.strokeStyle = MAP.BOUNDS
  ctx.lineWidth = 2 / k
  ctx.setLineDash([7 / k, 6 / k])
  ctx.stroke(L.walk)
  ctx.restore()
}

/** Size a canvas's backing store to its CSS size at the device pixel ratio (capped at 2). */
export function sizeCanvas(c: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = Math.round(w * dpr)
  const H = Math.round(h * dpr)
  if (c.width !== W || c.height !== H) (c.width = W), (c.height = H)
  return dpr
}
