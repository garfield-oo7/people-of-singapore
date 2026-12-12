import { findPath } from '../nav'
import { walkRectOf, active, type Pose } from '../districts/active'
import { districtOfLocation } from '../districts/registry'
import { claim, isFree, nearestFree, placesIn, release, standOf } from '../sit/occupancy'
import type { Place } from '../sit/places'

// Offline characters: they keep walking around their neighbourhood.
// Nothing more — pick a walkable destination, walk there around buildings, repeat.

const WALK_MIN = 1.15
const WALK_MAX = 1.5
const TURN_RATE = 2.6 // rad/s — calm, natural turns
const VISITOR_RADIUS = 14


// Café break spots come from the loaded district (kopitiam tables, café fronts…).
type Break = Pose
const taken = new Set<Break>()

/**
 * Sitting a while: walking to a free place (`go`), easing down onto it, seated, easing back up to where they
 * stood. The place is claimed from `go` until they are up again, so nobody else heads for it.
 */
type Sitting =
  | { stage: 'go'; place: Place; stand: [number, number] }
  | { stage: 'down' | 'up'; place: Place; stand: [number, number]; t: number }
  | { stage: 'seated'; place: Place; stand: [number, number]; left: number }
const DOWN_S = 0.5
const UP_S = 0.45
/** A resident whose starting spot is this close to a free place starts out sitting on it. */
const START_SEATED_R = 1.1

let budget = 0
/** Limits path searches per frame (called once per frame by <People/>). */
export const resetWanderBudget = () => (budget = 2)

const ease = (t: number) => t * t * (3 - 2 * t)
const angleTo = (a: number, b: number) => {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

export class Wanderer {
  x: number
  z: number
  facing: number
  speed = 0
  feet = 0
  private readonly area: { minX: number; maxX: number; minZ: number; maxZ: number }
  private readonly pace = WALK_MIN + Math.random() * (WALK_MAX - WALK_MIN)
  private readonly phase = Math.random() * 10
  private path: [number, number][] = []
  private idx = 0
  private stuckT = 0
  private lastX = 0
  private lastZ = 0
  /** Standing still: a short pause, or a longer café break. */
  private restT = 0
  private restFace: number | null = null
  private headingTo: Break | null = null
  private at: Break | null = null
  private sitting: Sitting | null = null
  /** their claim on the place they sit at is made (made on update: React may build, drop or remount a Wanderer) */
  private held = false

  /**
   * People whose neighbourhood is built roam all of it. People from a
   * neighbourhood that isn't built yet stay around the spot they chose
   * (they never wander as if they lived somewhere else).
   */
  constructor(x: number, z: number, facing: number, neighbourhood: string) {
    this.x = this.lastX = x
    this.z = this.lastZ = z
    this.facing = facing
    // residents roam their whole district; visitors (district not built yet) stay near their spot
    const home = districtOfLocation(neighbourhood)
    const r = walkRectOf(active.def)
    this.area =
      home.built && home.id === active.def.id
        ? { minX: r.minX + 3, maxX: r.maxX - 3, minZ: r.minZ + 3, maxZ: r.maxZ - 3 }
        : { minX: x - VISITOR_RADIUS, maxX: x + VISITOR_RADIUS, minZ: z - VISITOR_RADIUS, maxZ: z + VISITOR_RADIUS }
    // a spot beside a stool or a bench (the kopitiam, the void deck): they are sitting there when you arrive
    const seat = nearestFree(x, z, START_SEATED_R, this)
    const stand = seat && standOf(seat.place)
    if (seat && stand) {
      this.sitting = { stage: 'seated', place: seat.place, stand, left: 60 + Math.random() * 120 }
      this.x = seat.place.x
      this.z = seat.place.z
      this.facing = seat.place.yaw
    }
  }

  /** On a seat, or getting on or off one (no collisions, no turning to face you). */
  get onSeat() {
    return this.sitting !== null && this.sitting.stage !== 'go'
  }

  /** How far down onto the seat they are (0 standing, 1 seated), and its height. */
  get sit(): { k: number; h: number } | null {
    const s = this.sitting
    if (!s || s.stage === 'go') return null
    const k = s.stage === 'seated' ? 1 : s.stage === 'down' ? ease(s.t) : 1 - ease(s.t)
    return { k, h: s.place.h }
  }

  /** Head for a free place to sit, when one in their area is a walk away. */
  private goSit() {
    const free = placesIn().filter((p) => this.inArea(p.x, p.z) && isFree(p, this))
    const place = free[Math.floor(Math.random() * free.length)]
    const stand = place && standOf(place)
    if (!stand || budget <= 0) return false
    budget--
    const p = findPath(this.x, this.z, stand[0], stand[1], this.feet)
    // the route grid can't thread between close tables: leave those places to people who walk in by hand
    const end = p?.at(-1)
    if (!p || !end || Math.hypot(end[0] - stand[0], end[1] - stand[1]) > 1) return false
    p.push(stand)
    this.path = p
    this.idx = 1
    this.sitting = { stage: 'go', place, stand }
    claim(place, this)
    this.held = true
    return true
  }

  /** The sitting routine, while it runs. True when it moved them this frame. */
  private sitStep(dt: number) {
    const s = this.sitting
    if (!s || s.stage === 'go') return false
    this.speed = 0
    const { place, stand } = s
    if (s.stage === 'seated') {
      ;[this.x, this.z, this.facing] = [place.x, place.z, place.yaw]
      s.left -= dt
      if (s.left <= 0) this.sitting = { stage: 'up', place, stand, t: 0 }
      return true
    }
    s.t = Math.min(1, s.t + dt / (s.stage === 'down' ? DOWN_S : UP_S))
    const k = ease(s.stage === 'down' ? s.t : 1 - s.t)
    this.x = stand[0] + (place.x - stand[0]) * k
    this.z = stand[1] + (place.z - stand[1]) * k
    if (s.stage === 'down') this.facing += angleTo(this.facing, place.yaw) * Math.min(1, dt * 8)
    if (s.t < 1) return true
    if (s.stage === 'down') this.sitting = { stage: 'seated', place, stand, left: 15 + Math.random() * 25 }
    else {
      this.leaveSeat()
      this.restT = 0.5 + Math.random()
      this.restFace = null
    }
    return true
  }

  /** Let go of their claim while they're off the street (unmounted); the next update takes it back if it's still free. */
  unclaim() {
    this.held = false
    release(this)
  }

  /** Give up the place they hold (they got up, or never got there). */
  leaveSeat() {
    this.sitting = null
    this.held = false
    release(this)
  }

  private pickDestination() {
    if (budget <= 0) return false
    budget--
    const a = this.area
    for (let tries = 0; tries < 6; tries++) {
      const tx = a.minX + Math.random() * (a.maxX - a.minX)
      const tz = a.minZ + Math.random() * (a.maxZ - a.minZ)
      const far = Math.hypot(tx - this.x, tz - this.z)
      if (far < 8 && tries < 5) continue // keep exploring — prefer somewhere a bit away
      const p = findPath(this.x, this.z, tx, tz, this.feet)
      if (!p || p.length < 2) continue
      // the path ends on a walkable cell; make sure it's still inside our area
      const [ex, ez] = p[p.length - 1]
      if (ex < a.minX || ex > a.maxX || ez < a.minZ || ez > a.maxZ) continue
      this.path = p
      this.idx = 1
      return true
    }
    return false
  }

  private inArea(x: number, z: number) {
    const a = this.area
    return x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ
  }

  /** Reached the end of a walk: sometimes pause, sometimes head for a café break or a seat. */
  private arrived() {
    if (this.sitting?.stage === 'go') {
      // at the seat: sit down, unless someone else got there first
      const { place, stand } = this.sitting
      if (isFree(place, this)) this.sitting = { stage: 'down', place, stand, t: 0 }
      else this.leaveSeat()
      return
    }
    if (this.headingTo) {
      // at the café — stay a while
      this.at = this.headingTo
      this.headingTo = null
      this.restT = 15 + Math.random() * 25
      this.restFace = this.at.face
      return
    }
    const roll = Math.random()
    if (roll < 0.3) {
      const free = active.def.breaks.filter((b) => !taken.has(b) && this.inArea(b.x, b.z))
      const b = free[Math.floor(Math.random() * free.length)]
      if (b && budget > 0) {
        budget--
        const p = findPath(this.x, this.z, b.x, b.z, this.feet)
        if (p) {
          p.push([b.x, b.z])
          this.path = p
          this.idx = 1
          this.headingTo = b
          taken.add(b)
          return
        }
      }
    }
    if (roll < 0.5 && this.goSit()) return
    if (roll < 0.75) {
      this.restT = 3 + Math.random() * 6 // stop for a moment
      this.restFace = null
    }
  }

  update(dt: number) {
    if (this.sitting && !this.held) {
      // starting out seated, or back on the street: take the place, unless someone else took it meanwhile
      const { place, stand } = this.sitting
      if (isFree(place, this)) {
        claim(place, this)
        this.held = true
      } else {
        this.sitting = null
        ;[this.x, this.z] = stand
      }
    }
    if (this.sitStep(dt)) return
    // standing still
    if (this.restT > 0) {
      this.restT -= dt
      this.speed = Math.max(0, this.speed - dt * 3)
      if (this.restFace !== null) {
        const a = angleTo(this.facing, this.restFace)
        this.facing += Math.sign(a) * Math.min(Math.abs(a), TURN_RATE * dt)
      }
      if (this.restT <= 0 && this.at) {
        taken.delete(this.at)
        this.at = null
      }
      this.lastX = this.x
      this.lastZ = this.z
      this.stuckT = 0
      return
    }
    if (this.idx >= this.path.length) {
      if (this.path.length) {
        this.path = []
        this.arrived()
        return
      }
      if (!this.pickDestination()) {
        this.speed = Math.max(0, this.speed - dt * 2)
        return
      }
    }
    const [tx, tz] = this.path[this.idx]
    const dx = tx - this.x
    const dz = tz - this.z
    const d = Math.hypot(dx, dz)
    const last = this.idx === this.path.length - 1
    if (d < (last && (this.headingTo || this.sitting) ? 0.2 : 0.6)) {
      this.idx++
      return
    }
    // turn toward the next corner at a limited rate, with a slight wander in the heading
    const wobble = Math.sin(performance.now() / 1000 * 0.7 + this.phase) * 0.12
    const a = angleTo(this.facing, Math.atan2(dx, dz) + wobble)
    this.facing += Math.sign(a) * Math.min(Math.abs(a), TURN_RATE * dt)
    // ease off for sharp turns, otherwise stroll
    // and slow down smoothly into the end of a walk (no sudden stops)
    const ease = last ? Math.min(1, 0.3 + d / 1.5) : 1
    const want = this.pace * ease * Math.max(0.25, 1 - Math.max(0, Math.abs(a) - 0.4) / 1.2)
    this.speed += (want - this.speed) * Math.min(1, dt * 3)
    const step = Math.min(d, this.speed * dt)
    if (last && d < 1) {
      // final step: walk straight onto the spot (never circle around it)
      this.x += (dx / d) * step
      this.z += (dz / d) * step
    } else {
      this.x += Math.sin(this.facing) * step
      this.z += Math.cos(this.facing) * step
    }

    // never get stuck: no real progress for a few seconds → find a new way
    this.stuckT += dt
    if (this.stuckT > 3) {
      if (Math.hypot(this.x - this.lastX, this.z - this.lastZ) < 0.8) {
        this.path = []
        this.idx = 0
        if (this.headingTo) taken.delete(this.headingTo)
        this.headingTo = null
        if (this.sitting) this.leaveSeat()
      }
      this.lastX = this.x
      this.lastZ = this.z
      this.stuckT = 0
    }
  }
}
