// LIVE CITY (CLAUDE.md Phase 8A) — numbers shared by the game (src/game/net) and the room server (realtime/).
// Plain TypeScript only: no `@/` imports, no DOM, no Node — both builds compile this folder.

import { inRaffles } from './boatQuay'

/** Districts that have rooms (the built ones, src/game/districts/registry.ts). */
export const ROOM_DISTRICTS = ['tanjongpagar', 'raffles', 'marinabay', 'eastcoastpark', 'sentosa', 'kampongglam', 'joochiat', 'tiongbahru'] as const
export type RoomDistrict = (typeof ROOM_DISTRICTS)[number]

/**
 * The default district (owner, 2026-11-24): where a guest starts, where visitors from unbuilt districts
 * stay, and the room the server falls back to. The one source of truth for both builds.
 */
export const DEFAULT_DISTRICT: RoomDistrict = 'raffles'

/** Server ticks per second while anyone is moving. */
export const TICK_HZ = 10
export const TICK_MS = 1000 / TICK_HZ
/** The game sends its position at most this often, and only when it changed. */
export const SEND_HZ = 10

/** You receive the people within this radius (m); they drop out a little further on, so the edge doesn't flicker. */
export const INTEREST_R = 40
export const INTEREST_DROP_R = 44

/** A room fills to ROOM_CAP members before the next shard opens; HARD is the refusal line. */
export const ROOM_CAP = 150
export const ROOM_HARD_CAP = 160

/** Legacy square half-sizes, in metres. */
export const BOUNDS: Record<RoomDistrict, number> = { tanjongpagar: 56, raffles: 46, marinabay: 46, eastcoastpark: 426, sentosa: 125, kampongglam: 151, joochiat: 98, tiongbahru: 117 }

/** Walking and network limits in the district's local frame, in metres. */
export type WalkRect = { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
export const WALK_RECT: Record<RoomDistrict, WalkRect> = {
  marinabay: { minX: -115, maxX: 150, minZ: -270, maxZ: 208 },
  tanjongpagar: { minX: -96, maxX: 90, minZ: -152, maxZ: 144 },
  raffles: { minX: -172, maxX: 35, minZ: -207, maxZ: 80 },
  eastcoastpark: { minX: -358, maxX: 426, minZ: -57, maxZ: 136 },
  kampongglam: { minX: -112, maxX: 32, minZ: -17, maxZ: 151 },
  joochiat: { minX: -76, maxX: 76, minZ: -98, maxZ: 98 },
  tiongbahru: { minX: -117, maxX: 117, minZ: -110, maxZ: 110 },
  sentosa: { minX: -103, maxX: 103, minZ: -55, maxZ: 125 },
}

/** True when (x, z) lies inside the district's walkable window, grown by `pad` m on every side. */
export const inWalk = (district: RoomDistrict, x: number, z: number, pad = 0) => {
  const r = WALK_RECT[district]
  return (district !== 'raffles' || inRaffles(x,z,pad)) && x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad
}

/** Player speeds, m/s (src/game/player/Player.tsx). */
export const WALK = 3.0
export const RUN = 6.8
/** Movement check: how far over RUN a client may drift (lag, frame spikes). */
export const SPEED_TOL = 1.5
/** Slack on top of the speed budget, m. */
export const MOVE_SLACK = 0.3
/** Most distance a burst may cover at once: half a second at full tolerated speed. */
export const BURST_S = 0.5

/** Remote people are drawn this far in the past, so there are always two snapshots to blend between. */
export const INTERP_MS = 120
/** Longest the game guesses ahead when a snapshot is late. */
export const EXTRAP_MS = 250
/** No data for this long: the person stands still. */
export const STALE_MS = 3000

/** Size caps. A HELLO carries the login token, so it may be bigger. */
export const MAX_MSG_BYTES = 64
export const MAX_HELLO_BYTES = 4096
/** More than this many messages a second, for FLOOD_S seconds, closes the socket. */
export const MAX_MSGS_PER_S = 30
export const FLOOD_S = 3
/** The first message must be HELLO, within this long. */
export const HELLO_TIMEOUT_MS = 5000
/** The room stops ticking when nobody has moved for this long (so it can sleep). */
export const IDLE_STOP_MS = 2000
/**
 * Standing still this long takes you off the live map: to everyone else you go offline and wander again,
 * like other offline members. Moving rejoins by itself.
 */
export const AWAY_MS = 10 * 60_000

/** Close codes. */
export const CLOSE = {
  FULL: 4001,
  REPLACED: 4002,
  FLOOD: 4003,
  HELLO_TIMEOUT: 4004,
  BAD: 4005,
  /** not signed in, or not an approved member: the live city is members only */
  NOT_MEMBER: 4006,
  /** the login token ran out: rejoin with a fresh one */
  EXPIRED: 4007,
  /** stood still for AWAY_MS: off the live map until you move again */
  AWAY: 4008,
} as const

/** "tanjongpagar#2" — district plus shard number (1-based). */
export const roomName = (d: RoomDistrict, shard: number) => `${d}#${shard}`
export function parseRoom(name: string): { district: RoomDistrict; shard: number } | null {
  const m = /^([a-z]+)#([1-9]\d{0,2})$/.exec(name)
  if (!m || !(ROOM_DISTRICTS as readonly string[]).includes(m[1])) return null
  return { district: m[1] as RoomDistrict, shard: Number(m[2]) }
}
