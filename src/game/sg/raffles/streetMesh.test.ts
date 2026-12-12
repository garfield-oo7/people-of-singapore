import { expect, it } from 'vitest'
import { Color, ShapeUtils, Vector2 } from 'three'
import type { Pt } from '../osm'
import { R } from './palette'
import { addQuayPaving, addStreets } from './streetMesh'
import { kerbRuns, pavingY, roadOffset, streetLamps, streetSignals, streetTrees } from './streets'

it('keeps both park-side yellow lines continuous through the Battery Road bends and the Chulia junction', () => {
  const stripes: (readonly Pt[])[] = []
  const yellow = new Color(R.KERB_YELLOW)
  addStreets({
    skin: 0,
    tri() {},
    cap(points, _, color) {
      if (color.equals(yellow)) stripes.push(points)
    },
  })
  for (let x = -20; x < 7; x += 0.1) {
    const hits = stripes.flatMap((poly) => {
      const zs = poly.flatMap(([a, z], j) => {
        const [b, end] = poly[(j + 1) % poly.length]
        return (a > x) !== (b > x) ? [z + (end - z) * (x - a) / (b - a)] : []
      })
      return zs.filter((z) => z > -76 && z < -65)
    })
    // A slice through a mitre also hits the abutting ends of two strips.
    // Cancel their shared seam, leaving two pairs of outer edges.
    const boundary = hits.filter((z, i) => !hits.some((other, j) => i !== j && Math.abs(z - other) < 1e-7))
    expect(boundary, `paint at x=${x.toFixed(1)}`).toHaveLength(4)
  }
})

it('lays asphalt above the park tiles and keeps the street strips free of folds at junctions', () => {
  const asphalt = new Color(R.ROAD)
  const yellow = new Color(R.KERB_YELLOW)
  const pavement = new Color(R.GRANITE)
  addStreets({
    skin: 0,
    tri() {},
    cap(points, y, color) {
      if (color.equals(asphalt)) expect(y).toBeGreaterThan(Math.max(pavingY.path, pavingY.park))
      if (color.equals(yellow)) expect(y).toBeGreaterThan(pavingY.asphalt)
      if (!color.equals(pavement) && !color.equals(asphalt) && !color.equals(yellow)) return
      const ring = points.map(([x, z]) => new Vector2(x, -z))
      const triangles = ShapeUtils.triangulateShape(ring, [])
      const area = triangles.reduce((sum, tri) => sum + Math.abs(ShapeUtils.area(tri.map((i) => ring[i]))), 0)
      expect(area).toBeCloseTo(Math.abs(ShapeUtils.area(ring)), 6)
    },
  })
})

it('keeps kerbside posts, tree trunks and planting clear of traffic and painted lines', () => {
  const clearance = (x: number, z: number) => Math.min(...kerbRuns.map(run => roadOffset(run, x, z)))
  const conflicts: string[] = []
  for (const [x, z] of [...streetLamps, ...streetSignals, ...streetTrees]) {
    if (clearance(x, z) < 0.15) conflicts.push(`post at ${x},${z}`)
  }
  const leaves = [R.STREET_LEAF, R.PLANTER_GREEN].map(c => new Color(c))
  addStreets({
    skin: 0,
    tri(a, b, c, color) {
      if (c[1] < 1 && leaves.some(l => color.equals(l)) && [a, b, c].some(([x, , z]) => clearance(x, z) < 0))
        conflicts.push(`shrub at ${c[0].toFixed(1)},${c[2].toFixed(1)}`)
    },
    cap(points, y, color) {
      if (y >= 1 || !leaves.some(c => color.equals(c))) return
      if (points.some(([x, z]) => clearance(x, z) < 0)) conflicts.push(`planter near ${points[0].map(Math.round)}`)
    },
  })
  addQuayPaving({
    skin: 0,
    tri(a, b, c) {
      for (const [x, , z] of [a, b, c]) if (clearance(x, z) < 0) conflicts.push(`tile at ${x},${z}`)
    },
    cap() {},
  })
  expect([...new Set(conflicts)]).toEqual([])
})
