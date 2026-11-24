import type { AABB } from '../layout'
import type { Pt } from '../sg/osm'

/** Cover a convex footprint with boxes that overhang by at most the strip depth. */
export function footprintColliders(ring: readonly Pt[], bottom: number, top: number): AABB[] {
  const low = Math.min(...ring.map((p) => p[1]))
  const high = Math.max(...ring.map((p) => p[1]))
  const count = Math.ceil((high - low) / 0.25)
  const depth = (high - low) / count
  return Array.from({ length: count }, (_, i) => {
    const start = low + i * depth, end = low + (i + 1) * depth
    const xs: number[] = []
    for (let j = 0; j < ring.length; j++) {
      const [ax, az] = ring[j], [bx, bz] = ring[(j + 1) % ring.length]
      if (az >= start && az <= end) xs.push(ax)
      for (const z of [start, end]) {
        if (Math.min(az, bz) < z && z < Math.max(az, bz)) xs.push(ax + (bx - ax) * (z - az) / (bz - az))
      }
    }
    return { min: [Math.min(...xs), bottom, start], max: [Math.max(...xs), top, end] }
  })
}
