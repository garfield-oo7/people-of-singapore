// Layout pieces every district shares. Each district's own scene lives under src/game/sg/<district>/.

export const BASE = 0.15 // sidewalk / lot height

export type AABB = { min: [number, number, number]; max: [number, number, number]; movementOnly?: true }

/** The portal ring's two side pillars block; walk through the middle. */
export function portalColliders(px: number, pz: number, face: number): AABB[] {
  const ax = Math.abs(Math.sin(face)) > 0.5 // ring faces ±X → pillars spread along Z
  const out: AABB[] = []
  for (const s of [-1, 1]) {
    const cx = px + (ax ? 0 : s * 2.45)
    const cz = pz + (ax ? s * 2.45 : 0)
    out.push({ min: [cx - 0.5, 0, cz - 0.5], max: [cx + 0.5, 6, cz + 0.5] })
  }
  return out
}
