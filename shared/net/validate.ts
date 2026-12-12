import { BURST_S, inWalk, MOVE_SLACK, RUN, SPEED_TOL, type RoomDistrict } from './config'

// The room's movement check (CLAUDE.md Phase 8A). A distance budget that refills at the fastest tolerated
// speed: lag bursts (several moves arriving at once) spend saved-up budget, but flooding small steps can't
// add up to more than RUN × SPEED_TOL over time. Pure, so it's tested without a server.

export type MoveState = { x: number; z: number; t: number; budget: number }

const RATE = RUN * SPEED_TOL
const CAP = RATE * BURST_S + MOVE_SLACK

export const inBounds = (district: RoomDistrict, x: number, z: number) =>
  Number.isFinite(x) && Number.isFinite(z) && inWalk(district, x, z, district === 'raffles' && z < -90 ? 0.008 : 0)

/** The first position after joining may be anywhere in bounds (spawn, or arriving from the portal). */
export function firstMove(district: RoomDistrict, x: number, z: number, t: number): MoveState | null {
  return inBounds(district, x, z) ? { x, z, t, budget: CAP } : null
}

/** The new state if the move is allowed, otherwise null (the room snaps them back to `prev`). */
export function checkMove(district: RoomDistrict, prev: MoveState, x: number, z: number, t: number): MoveState | null {
  if (!inBounds(district, x, z)) return null
  const dt = Math.max(0, (t - prev.t) / 1000)
  const budget = Math.min(CAP, prev.budget + dt * RATE)
  const d = Math.hypot(x - prev.x, z - prev.z)
  if (d > budget) return null
  return { x, z, t, budget: budget - d }
}
