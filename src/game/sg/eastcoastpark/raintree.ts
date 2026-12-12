import type { AABB } from '../../layout'
import { insidePoly } from '../field'
import type { Pt } from '../osm'

// © OpenStreetMap contributors. Green-roof pavilion, way 764400520.
export const pavilion: Pt[] = [
  [99.15, -23.96], [109.86, -23.11], [108.38, -3.41], [121.83, -2.34], [123.35, -22.43],
  [133.66, -21.61], [132.39, -4.86], [125.31, -5.42], [125.09, -2.44], [126.47, -2.33],
  [125.82, 6.36], [103.55, 4.60], [104.18, -3.55], [105.08, -3.48], [105.35, -7.04], [97.90, -7.63],
]
export const pavilionRoof = 3.43
export const pavilionPosts: Pt[] = [
  [100.3, -22.7], [108.7, -22], [99.7, -15], [108.1, -14.3], [99, -8.7], [107, -7.9],
  [124.4, -21.3], [132.5, -20.6], [123.7, -14.3], [131.9, -13.6], [123.1, -7.2], [131.4, -6.2],
  [105.1, 2.6], [115, 3.4], [124.7, 4.1], [115.3, -1.9],
]

// OSM node 5967869581. Roof and slab dimensions estimated from the 2025 panorama.
export const hut: Pt = [50.57, 55.62]
const hutEave = 3.11
export const hutRoof = { width: 7.5, height: 4.70, eave: hutEave, poly: [
  [hut[0] - 3.75, hut[1] - 3.75], [hut[0] - 3.75, hut[1] + 3.75],
  [hut[0] + 3.75, hut[1] + 3.75], [hut[0] + 3.75, hut[1] - 3.75],
] satisfies Pt[] }
export const hutPosts: Pt[] = [-2.7, 2.7].flatMap(dx => [-2.7, 2.7].map((dz): Pt => [hut[0] + dx, hut[1] + dz]))

// NParks' photographed swing type, on the southern side of playground way 956448763.
export const basket = { x: 172, z: -4, h: 0.49, w: 0.94, yaw: 0 }
export const screenCentres: Pt[] = [[103.9, -22.3], [128.3, -20.9]]
export function onSwingPad(x: number, z: number) {
  return Math.abs(x - basket.x) < 3.2 && Math.abs(z - basket.z) < 2.6
}

export function onShelterFloor(x: number, z: number) {
  return (Math.abs(x - hut[0]) < 3.45 && Math.abs(z - hut[1]) < 3.45) || insidePoly(x, z, pavilion)
}

export const shelterColliders: AABB[] = [...pavilionPosts, ...hutPosts].map(([x, z]) => ({
  min: [x - 0.14, 0.06, z - 0.14], max: [x + 0.14, 3.1, z + 0.14],
}))
for (const [x, z] of screenCentres) {
  shelterColliders.push({ min: [x - 1.76, 0.06, z - 0.08], max: [x + 1.76, 3.16, z + 0.08] })
}
for (const side of [-1, 1]) {
  for (const front of [-1, 1]) {
    const x = basket.x + side * 2.15
    const z = basket.z + front * 0.45
    shelterColliders.push({ min: [x - 0.07, 0.06, z - 0.2], max: [x + 0.07, 2.9, z + 0.2] })
  }
}
shelterColliders.push({ min: [basket.x - 0.6, 0.43, basket.z - 0.6], max: [basket.x + 0.6, 0.67, basket.z + 0.6] })

// Horizontal roof slices stop the follow camera under the wings while keeping the courtyard open.
for (let x = 98; x < 134; x++) {
  const mid = x + 0.5
  const crossings: number[] = []
  for (let i = 0; i < pavilion.length; i++) {
    const [ax, az] = pavilion[i], [bx, bz] = pavilion[(i + 1) % pavilion.length]
    if ((ax > mid) !== (bx > mid)) crossings.push(az + (bz - az) * (mid - ax) / (bx - ax))
  }
  crossings.sort((a, b) => a - b)
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    shelterColliders.push({ min: [x, 3.16, crossings[i]], max: [x + 1, pavilionRoof, crossings[i + 1]] })
  }
}
shelterColliders.push({
  min: [hut[0] - hutRoof.width / 2, hutRoof.eave - 0.14, hut[1] - hutRoof.width / 2],
  max: [hut[0] + hutRoof.width / 2, hutRoof.eave, hut[1] + hutRoof.width / 2],
})
