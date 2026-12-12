import { rng } from '../../textures'
import { cap, Geo } from '../build'
import { insidePoly } from '../field'
import { groynes } from './layout'
import { ECP } from './palette'

type Vertex = [number, number, number]

// Low interlocking armour stones, tapered down to the mapped waterline.
export function addGroynes(geometry: Geo) {
  const random = rng(692845)
  for (const ring of groynes) {
    cap(geometry.color(ECP.groyneBase), ring, 0.082)
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1])
    const minX = Math.min(...xs), maxX = Math.max(...xs)
    const minZ = Math.min(...zs), maxZ = Math.max(...zs)
    for (let row = 0; minZ + row * 0.84 < maxZ; row++) {
      for (let col = minX + (row % 2) * 0.55; col < maxX; col += 1.1) {
        const x = col + (random() - 0.5) * 0.48
        const z = minZ + row * 0.84 + (random() - 0.5) * 0.38
        if (!insidePoly(x, z, ring)) continue
        const rim = !insidePoly(x, z + 1.5, ring) || !insidePoly(x, z - 1.5, ring)
        const h = (rim ? 0.28 : 0.58) + random() * 0.39
        const yaw = random() * Math.PI
        const toe: Vertex[] = [], crown: Vertex[] = []
        for (let i = 0; i < 5; i++) {
          const angle = yaw + (i + random() * 0.3) * Math.PI * 2 / 5
          const dx = Math.cos(angle) * (0.65 + random() * 0.45)
          const dz = Math.sin(angle) * (0.52 + random() * 0.34)
          toe.push([x + dx, 0.01, z + dz])
          crown.push([x + dx * 0.66, h * (0.74 + random() * 0.25), z + dz * 0.66])
        }
        geometry.color(ECP.groyneStone[Math.floor(random() * ECP.groyneStone.length)])
        for (let i = 0; i < 5; i++) {
          const next = (i + 1) % 5
          geometry.quad(toe[i], crown[i], crown[next], toe[next])
          geometry.tri(crown[next], crown[i], [x, h, z])
        }
      }
    }
  }
}
