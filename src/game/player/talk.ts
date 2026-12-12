import { FLOOR_GAP } from '../people/bodies'

/** How close someone must be before you can talk to them, m. */
export const TALK_RANGE = 2.7
/** Who you're already talking to stays yours until someone else scores at least this much better. */
export const KEEP_MARGIN = 0.3
/** ...and until they're this far past TALK_RANGE, m. */
export const KEEP_CUSHION = 0.3

type Spot = { readonly x: number; readonly y: number; readonly z: number }
type Pick = { id: string; d: number; score: number }

/**
 * The person you'd talk to: the closest one roughly in front of you, within TALK_RANGE.
 * `current` (who you're talking to now) holds on through near-ties, so two people side by side
 * don't trade the prompt (and their hello) back and forth as you shuffle.
 */
export function talkTo(pos: Spot, facing: number, people: Iterable<readonly [string, Spot]>, current: string | null) {
  let best: Pick | null = null
  let kept: Pick | null = null
  const fx = Math.sin(facing)
  const fz = Math.cos(facing)
  for (const [id, b] of people) {
    if (id === 'portal' || Math.abs(b.y - pos.y) > FLOOR_GAP) continue
    const dx = b.x - pos.x
    const dz = b.z - pos.z
    const d = Math.hypot(dx, dz)
    if (d > TALK_RANGE + (id === current ? KEEP_CUSHION : 0)) continue
    const score = d - ((dx * fx + dz * fz) / Math.max(d, 0.001)) * 0.9
    const hit = { id, d, score }
    if (id === current) kept = hit
    if (d <= TALK_RANGE && (!best || score < best.score)) best = hit
  }
  return kept && (!best || kept.score <= best.score + KEEP_MARGIN) ? kept : best
}
