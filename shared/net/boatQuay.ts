// Raffles district metres, north is -Z. The waterfront follows OSM ways
// 477844779/80 to the public pavement outside parcel 126012559.
export type QuayPoint = [number, number]
export const rafflesCore = { minX: -130, maxX: 35, minZ: -90, maxZ: 80 }
// Section widths at the pavement, top landing and apron. Heights are estimates
// from the Chulia Street and river-facing panoramas, in district metres.
export const concourseSections = [
  { z: -90, left: -124, right: -96, y: 0.11 },
  { z: -98, left: -120, right: -96, y: 0.11 },
  { z: -104, left: -119.8, right: -96, y: 0.83 },
  { z: -143, left: -119.1, right: -96, y: 0.83 },
  { z: -151, left: -120, right: -87, y: 0.11 },
]
export function concourseAt(x: number, z: number) {
  for (let i = 1; i < concourseSections.length; i++) {
    const a = concourseSections[i - 1],
      b = concourseSections[i]
    if (z > a.z || z < b.z) continue
    const t = (z - a.z) / (b.z - a.z)
    // The room transmits centimetres. Keep rounded remote feet on the same slab.
    if (x >= a.left + (b.left - a.left) * t - 0.02 && x <= a.right + (b.right - a.right) * t + 0.02) return a.y + (b.y - a.y) * t
  }
  return null
}
// Keep the player's centre inland of the 0.65 m coping by its 0.38 m body radius.
export const quayOutline: QuayPoint[] = [
  [-130, 80],
  [35, 80],
  [35, -90],
  ...concourseSections.map((p): QuayPoint => [p.right, p.z]),
  [-83, -164.8],
  [-101.1, -168.98],
  [-136.7, -179.95],
  [-159.05, -204.7],
  [-169, -199.8],
  [-171, -194.5],
  [-166, -187],
  [-159, -178.7],
  [-150, -170.6],
  [-124, -157],
  ...concourseSections.map((p): QuayPoint => [p.left, p.z]).reverse(),
  [-130, -90],
]
export const quayDestination: QuayPoint = [-162.74, -195.74]
export const lobby = { minX: -101, maxX: -65, minZ: -140, maxZ: -106 }
export const pierRadius = 1.15
export const piers: QuayPoint[] = [
  [-118, -101],
  [-105, -100],
  [-118, -122],
  [-105, -121],
  [-116, -144],
  [-103, -143],
]
export const planters: QuayPoint[] = [
  [-115, -151],
  [-100, -149],
]
export const quaySolids = [
  lobby,
  ...[...piers, ...planters].map(([x, z]) => ({
    minX: x - pierRadius,
    maxX: x + pierRadius,
    minZ: z - pierRadius,
    maxZ: z + pierRadius,
  })),
]
export function inRaffles(x: number, z: number, pad = 0) {
  if (x >= rafflesCore.minX - pad && x <= rafflesCore.maxX + pad && z >= rafflesCore.minZ - pad && z <= rafflesCore.maxZ + pad)
    return true
  if (quaySolids.some((b) => x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad)) return false
  let inside = false
  for (let i = 0, j = quayOutline.length - 1; i < quayOutline.length; j = i++) {
    const [ax, az] = quayOutline[j],
      [bx, bz] = quayOutline[i]
    const dx = bx - ax,
      dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) <= pad + 1e-8) return true
    if (az > z !== bz > z && x < ax + ((z - az) * dx) / dz) inside = !inside
  }
  return inside
}
