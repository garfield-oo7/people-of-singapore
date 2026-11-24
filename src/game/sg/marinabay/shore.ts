import type { Field } from '../field'
import type { Pt } from '../osm'

// The shore as a signed-distance field over the water outlines (kit candidate: the same field the kit
// builds over carriageways, here over water). d < 0 on water, d > 0 on land, clamped to ±reach.
// Outlines that abut (the river meeting the bay) union cleanly: a node is wet if any outline holds it.

export function shoreField(water: readonly (readonly Pt[])[], half: number, cell: number, o: { hole?: number; reach?: number } = {}): Field {
  const n = Math.round((half * 2) / cell) + 1
  const x0 = -half
  const z0 = -half
  const reach = o.reach ?? cell * 3
  const dist = new Float32Array(n * n).fill(reach)
  const wet = new Uint8Array(n * n)
  for (const poly of water) {
    // wet nodes: scanline fill, row by row
    for (let j = 0; j < n; j++) {
      const z = z0 + j * cell
      const xs: number[] = []
      for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
        const [ax, az] = poly[k]
        const [bx, bz] = poly[i]
        if (az > z !== bz > z) xs.push(ax + ((z - az) * (bx - ax)) / (bz - az))
      }
      xs.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - x0) / cell))
        const i1 = Math.min(n - 1, Math.floor((xs[k + 1] - x0) / cell))
        for (let i = i0; i <= i1; i++) wet[j * n + i] = 1
      }
    }
    // distance to the outline, near it
    for (let s = 0; s < poly.length; s++) {
      const [ax, az] = poly[s]
      const [bx, bz] = poly[(s + 1) % poly.length]
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) / cell))
      const i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + reach - x0) / cell))
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) / cell))
      const j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + reach - z0) / cell))
      const dx = bx - ax
      const dz = bz - az
      const l2 = dx * dx + dz * dz || 1
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = x0 + i * cell - ax
          const pz = z0 + j * cell - az
          const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / l2))
          const v = Math.hypot(px - t * dx, pz - t * dz)
          const k = j * n + i
          if (v < dist[k]) dist[k] = v
        }
    }
  }
  const d = new Float32Array(n * n)
  const hole = o.hole ?? -1
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      const x = x0 + i * cell
      const z = z0 + j * cell
      const edge = i === 0 || j === 0 || i === n - 1 || j === n - 1
      d[k] = edge || Math.max(Math.abs(x), Math.abs(z)) < hole ? -reach : wet[k] ? -Math.max(dist[k], 0.01) : Math.max(dist[k], 0.01)
    }
  return { x0, z0, cell, cols: n, rows: n, d }
}
