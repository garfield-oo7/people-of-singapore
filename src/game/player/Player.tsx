'use client'

import * as THREE from 'three'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { RUN, WALK } from '@shared/net/config'
import { inWalk } from '@shared/net/config'
import { active, walkRectOf } from '../districts/active'
import { useGame } from '../store'
import { Avatar, type AvatarState } from '../characters/Avatar'
import { camRef, clampPitch, installInput, keys, look, stick } from './input'
import { CAMERA_CLEARANCE, constrainFollowCamera, constrainUnderpass, rayDistance, resolveCircle } from './collision'
import { bodies, player, PLAYER_R, resolveBodies } from '../people/bodies'
import { routeTo } from '../nav'
import { talkTo } from './talk'
import { FLY, HOLD, REPATH, legEnd, nextStage, type Trip } from '../travel/trip'
import { useRoute } from '../travel/route'
import { useDirectory } from '../people/directory'
import { profileRowLook } from '../people/profiles'
import { stepsFor, useOnboarding } from '../onboarding'
import { guestOnly, useAccess } from '../access'
import { useGuestPlayer } from '../guestPlayer'
import { DraftPlate } from '../hud/DraftPlate'
import { MyStatusBubble } from '../hud/MyStatusBubble'
import { footstep } from '../audio/footsteps'
import { isMapOpen } from '../map/state'
import { isSeated, isSitting, leaveSeat, sitStep, useSit, type SitFrame } from '../sit/me'
import { perfHooks } from '../device'
import { resolveMovingVehicles } from '../traffic/collision'

/** Set through window.__dob.camOverride (perfHooks only). */
let camOverride: { pos: [number, number, number]; at: [number, number, number] } | null = null
const spawnOf = () => new THREE.Vector3(active.def.spawn.x, 0, active.def.spawn.z)
/** Seconds the camera takes, at FOUND, to turn round to the place you walked to. */
const FOUND_TURN = 0.9
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

const damp = (a: number, b: number, rate: number, dt: number) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-rate * dt))
function dampAngle(a: number, b: number, rate: number, dt: number) {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * (1 - Math.exp(-rate * dt))
}

export function Player() {
  const root = useRef<THREE.Group>(null!)
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    camRef.current = camera
  }, [camera])
  const phase = useGame((s) => s.phase)
  const statusOpen = useGame((s) => s.statusOpen)
  const me = useDirectory((s) => s.me)
  const draftLook = useOnboarding(s => s.draft.look)
  const draftCharacter = useOnboarding((s) => s.draft.character)
  const step = useOnboarding((s) => s.step)
  const gateStage = useAccess((s) => s.stage)
  const gatePath = useAccess((s) => s.path)
  const localLook = useGuestPlayer(s => s.draft?.look ?? s.look)
  const localCharacter = useGuestPlayer(s => s.draft?.character ?? s.character)
  const hasGuestName = useGuestPlayer(s => !!(s.draft?.name ?? (s.look ? s.name : '')).trim())
  // In the online city, your ghost waits
  // behind the gate (and the email step) and you take shape from "pick your look" onward.
  const shaping = !!me || (gateStage === 'steps' && stepsFor(gatePath)[step] !== 'email')
  const local = guestOnly && !me
  const characterId = local ? localCharacter : phase === 'create' && shaping ? draftCharacter : me ? me.character : 'invisible'
  const avatarLook = local ? localLook ?? undefined : phase === 'create' ? profileRowLook({ character: draftCharacter, look: draftLook }) : profileRowLook(me)
  const charRef = useRef(characterId)
  charRef.current = characterId
  const avatar = useRef<AvatarState>({ mode: 'idle', speed: 0, wave: false, sit: 0, seat: 0 })

  const st = useRef({
    pos: spawnOf(),
    beforeCreate: new THREE.Vector3(),
    district: '',
    vel: new THREE.Vector3(),
    facing: Math.PI,
    camPos: new THREE.Vector3(),
    flyFrom: new THREE.Vector3(),
    flyLook: new THREE.Vector3(),
    stage: null as string | null,
    phase: '' as string,
    manual: false,
    /** The last resident offered for interaction, kept while offers are suspended. */
    talk: null as string | null,
    repathT: 0,
    targetDeck: -1,
    pathCheck: new THREE.Vector3(),
    /** The walk's waypoints, world XZ; [0] follows you. Published to useRoute when they change. */
    path: [] as [number, number][],
    trip: null as Trip | null,
    lookAt: new THREE.Vector3(6, 3, -4),
    landmarkT: 0,
    initialised: false,
    /** a move key or the stick was held last frame (a fresh press stands you up) */
    moveHeld: false,
    /** look.yaw when FOUND came up: the camera turns from it to face a place inside a building */
    foundYaw: 0,
    foundPitch: 0,
    lastFoundLook: { yaw: 0, pitch: 0 },
  })

  useEffect(() => installInput(), [])

  // a trip that ends (X, FOUND, travel, a new trip) leaves no route behind, even before the next frame
  useEffect(
    () =>
      useGame.subscribe((g, prev) => {
        if (prev.trip && g.trip !== prev.trip) useRoute.getState().set({ target: null, points: [], at: null })
      }),
    [],
  )

  useEffect(() => {
    player.pos = st.current.pos
    return () => {
      player.pos = null
    }
  }, [])

  // Hooks for scripted screenshots, debugging and perf captures (perfHooks: dev, or ?perf on localhost).
  useEffect(() => {
    if (!perfHooks) return
    ;(window as unknown as { __dob?: unknown }).__dob = {
      scene: () => scene,
      gl: () => gl,
      camera: () => camera,
      pos: () => st.current.pos.toArray().map((n) => +n.toFixed(2)),
      teleport: (x: number, z: number, yaw: number, pitch = 0.22) => {
        leaveSeat()
        st.current.pos.set(x, 0, z)
        look.yaw = yaw
        look.pitch = pitch
      },
      view: (yaw: number, pitch = 0.22) => {
        look.yaw = yaw
        look.pitch = pitch
      },
      /** Pin the camera to a fixed view (null releases it), so captures compare the same frame. */
      camOverride: (pos: [number, number, number] | null, at?: [number, number, number]) => {
        camOverride = pos && at ? { pos, at } : null
      },
    }
  }, [])

  const v = useMemo(
    () => ({
      fwd: new THREE.Vector3(),
      right: new THREE.Vector3(),
      wish: new THREE.Vector3(),
      target: new THREE.Vector3(),
      anchor: new THREE.Vector3(),
      head: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      goal: new THREE.Vector3(),
      face: new THREE.Vector3(),
      mid: new THREE.Vector3(),
      p: new THREE.Vector3(),
    }),
    [],
  )

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const s = st.current
    const game = useGame.getState()
    const talking = game.openId ? bodies.get(game.openId) : undefined
    const tracking = game.trip ? legEnd(game.trip) : undefined
    const stage = tracking ? game.trackStage : null
    const cinematic = stage === 'fly' || stage === 'hold'
    // until FOUND the trip has you: no seat or person is on offer
    const onTrip = cinematic || stage === 'walk'
    // a place inside a building: the walk ends on the pavement outside it
    const tripTo = game.trip?.target
    const inside =
      tracking && tripTo?.kind === 'place' && !game.trip?.via && Math.hypot(tripTo.place.x - tracking.x, tripTo.place.z - tracking.z) > 0.5 ? tripTo.place : null
    const frontage = tripTo?.kind === 'place' && !game.trip?.via ? tripTo.place.arrivalLookAt : undefined
    const mapOpen = isMapOpen()
    const memberPanel = game.profileOpen || game.statusOpen || game.invitesOpen || game.connectOpen
    const play = game.phase === 'play' && !talking && !memberPanel && !game.searchOpen && !game.paused && !cinematic && !game.portalOpen && !game.travel && !mapOpen
    const select = game.phase === 'create'
    if (game.district !== s.district) {
      // arrived in a district: step out of its portal (or start at its spawn)
      const first = s.district === ''
      const p = first ? active.def.spawn : active.def.arrival
      s.pos.set(p.x, active.def.ground(p.x, p.z), p.z)
      s.vel.set(0, 0, 0)
      s.facing = p.face
      look.yaw = p.face + Math.PI
      look.pitch = active.def.arrivalPitch ?? (first ? 0.22 : 0.18)
      if (!first) {
        s.camPos.set(p.x - Math.sin(p.face) * 4.2, 2.2, p.z - Math.cos(p.face) * 4.2)
        s.lookAt.set(p.x, 1.5, p.z)
      }
      s.path = []
      s.district = game.district
      leaveSeat()
    }
    if (game.phase !== s.phase) {
      // Frame the preview at the district spawn, then return the local player to their walk.
      if (select) {
        s.beforeCreate.copy(s.pos)
        leaveSeat()
        s.pos.copy(spawnOf())
        s.vel.set(0, 0, 0)
      } else if (local && s.phase === 'create') {
        s.pos.copy(s.beforeCreate)
      }
      s.phase = game.phase
    }
    const stageT = (performance.now() - game.trackT0) / 1000
    if (stage !== s.stage) {
      s.stage = stage
      if (stage !== 'found' || !frontage) s.manual = false
      s.repathT = 0
      if (stage === 'fly') {
        s.flyFrom.copy(s.camPos)
        s.flyLook.copy(s.lookAt)
      }
      if (stage === 'found') {
        s.foundYaw = look.yaw
        s.foundPitch = look.pitch
      }
    }
    if (!tracking && game.trip) game.stopTracking() // they left the district
    // the trip's route for the map and minimap: set on a new trip, cleared however the trip ends
    if (game.trip !== s.trip) {
      s.trip = game.trip
      s.path = []
      s.repathT = 0
      useRoute.getState().set({ target: game.trip?.target ?? null, points: [], at: tracking ? [tracking.x, tracking.z] : null })
    }

    // --- movement --------------------------------------------------------
    let ix = 0
    let iz = 0
    if (play) {
      if (keys.KeyW || keys.ArrowUp) iz += 1
      if (keys.KeyS || keys.ArrowDown) iz -= 1
      if (keys.KeyD || keys.ArrowRight) ix += 1
      if (keys.KeyA || keys.ArrowLeft) ix -= 1
    }
    if (play && (stick.x || stick.y)) {
      ix += stick.x
      iz += stick.y
    }
    let running = play && (keys.ShiftLeft || keys.ShiftRight || stick.run)
    const yaw = look.yaw
    v.fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw))
    v.right.set(Math.cos(yaw), 0, -Math.sin(yaw))
    v.wish.set(0, 0, 0).addScaledVector(v.fwd, iz).addScaledVector(v.right, ix)
    if (ix || iz) s.manual = true // WASD takes over from auto-travel

    // --- the trip: fly → hold → walk → found ------------------------------
    if (tracking && stage) {
      const bridges = active.def.footbridges
      const targetDeck = bridges?.deckAt(tracking.x, tracking.z, tracking.y) ?? -1
      const nearDeck = targetDeck >= 0 || (bridges?.deckAt(s.pos.x, s.pos.z, s.pos.y) ?? -1) >= 0
      const floorMatches = !nearDeck || Math.abs(s.pos.y - tracking.y) < 0.8
      const dTarget = floorMatches ? Math.hypot(tracking.x - s.pos.x, tracking.z - s.pos.z) : Infinity
      const next = nextStage(stage, stageT, dTarget)
      if (next === null) game.stopTracking()
      else if (next !== stage) {
        if (next === 'found' && frontage) {
          // Capture before publishing FOUND so a gesture between frames takes priority.
          s.lastFoundLook.yaw = look.yaw
          s.lastFoundLook.pitch = look.pitch
        }
        game.setTrackStage(next)
      }
      s.repathT -= dt
      if (stage === 'walk' && next === 'walk') {
        let changed = false
        // from the seat itself the route would start inside the seat wall, on whichever side its nearest open cell is
        if (s.repathT <= 0 && !isSitting()) {
          s.repathT = REPATH
          const end = s.path.at(-1)
          const moved = s.pos.distanceTo(s.pathCheck)
          const targetMoved = s.targetDeck !== targetDeck || !end || Math.hypot(tracking.x - end[0], tracking.z - end[1]) > 0.5
          // An automatic walker keeps its path until the target moves or progress stops.
          if (targetMoved || (s.manual ? moved > 0.5 : moved < 0.25)) {
            s.targetDeck = targetDeck
            s.path = routeTo(s.pos.x, s.pos.z, tracking.x, tracking.z, s.pos.y, tracking.y)
            changed = true
          }
          s.pathCheck.copy(s.pos)
        }
        // drop waypoints we've reached
        while (s.path.length > 1 && Math.hypot(s.path[1][0] - s.pos.x, s.path[1][1] - s.pos.z) < 0.7) {
          s.path.shift()
          changed = true
        }
        s.path[0] = [s.pos.x, s.pos.z]
        if (changed) useRoute.getState().set({ points: s.path.slice(), at: [tracking.x, tracking.z] })
        if (play && !s.manual && s.path.length > 1) {
          const [nx, nz] = s.path[1]
          v.wish.set(nx - s.pos.x, 0, nz - s.pos.z)
          running = true
          // ease the camera round behind the direction of travel
          look.yaw = dampAngle(look.yaw, Math.atan2(-v.wish.x, -v.wish.z), 2.2, dt)
        }
      } else {
        const facing = frontage ?? inside
        if (stage === 'found' && frontage && (look.yaw !== s.lastFoundLook.yaw || look.pitch !== s.lastFoundLook.pitch)) s.manual = true
        if (stage === 'found' && facing && !s.manual) {
          // Turn towards the frontage from the actual arrival position, in either direction of approach.
          let d = Math.atan2(s.pos.x - facing.x, s.pos.z - facing.z) - s.foundYaw
          d = Math.atan2(Math.sin(d), Math.cos(d))
          const turn = ease(Math.min(1, stageT / FOUND_TURN))
          look.yaw = s.foundYaw + d * turn
          if (frontage?.height != null) {
            const distance = Math.hypot(s.pos.x - frontage.x, s.pos.z - frontage.z)
            const pitch = clampPitch(Math.max(-0.23, Math.atan2(1.5 - frontage.height, distance)))
            look.pitch = THREE.MathUtils.lerp(s.foundPitch, pitch, turn)
            s.lastFoundLook.pitch = look.pitch
          }
          s.lastFoundLook.yaw = look.yaw
        }
        if (s.path.length) {
          s.path = []
          useRoute.getState().set({ points: [] })
        }
        // keep the target ring on someone who's moving
        if (s.repathT <= 0) {
          s.repathT = REPATH
          useRoute.getState().set({ at: [tracking.x, tracking.z] })
        }
      }
    }

    // --- sitting: E near a free seat, up again on E, a fresh move or the trip's walk (whatever is open) ---
    const held = !!(ix || iz)
    const offer = play && !onTrip
    const person = offer ? talkTo(s.pos, s.facing, bodies, s.talk) : null
    if (offer) s.talk = person?.id ?? null
    const seat: SitFrame | null = sitStep(s.pos.x, s.pos.z, s.facing, dt, offer, (held && !s.moveHeld) || stage === 'walk', person?.d)
    s.moveHeld = held
    if (seat) v.wish.set(0, 0, 0)

    const moving = v.wish.lengthSq() > 0
    // analog stick: a gentle push walks slowly (keyboard is always full speed)
    const analog = !running && (stick.x || stick.y) ? Math.min(1, Math.hypot(stick.x, stick.y)) : 1
    if (moving) v.wish.normalize()
    v.target.copy(v.wish).multiplyScalar((running ? RUN : WALK) * analog)
    s.vel.lerp(v.target, 1 - Math.exp(-(moving ? 9 : 12) * dt))
    const beforeX = s.pos.x, beforeZ = s.pos.z
    if (seat) {
      s.vel.set(0, 0, 0)
      s.pos.x = seat.x
      s.pos.z = seat.z
    } else {
      s.pos.addScaledVector(s.vel, dt)
      resolveBodies(s.pos, PLAYER_R)
      resolveMovingVehicles(s.pos, PLAYER_R)
      resolveCircle(s.pos, PLAYER_R)
    }
    const w = walkRectOf(active.def)
    s.pos.x = THREE.MathUtils.clamp(s.pos.x, w.minX, w.maxX)
    s.pos.z = THREE.MathUtils.clamp(s.pos.z, w.minZ, w.maxZ)
    if (!inWalk(active.def.id, s.pos.x, s.pos.z)) {
      if (inWalk(active.def.id, beforeX, s.pos.z)) s.pos.x = beforeX
      else if (inWalk(active.def.id, s.pos.x, beforeZ)) s.pos.z = beforeZ
      else s.pos.set(beforeX, s.pos.y, beforeZ)
      resolveCircle(s.pos, PLAYER_R)
      if (!inWalk(active.def.id, s.pos.x, s.pos.z)) s.pos.set(beforeX, s.pos.y, beforeZ)
    }
    constrainUnderpass(s.pos, beforeX, beforeZ)
    s.pos.y = damp(s.pos.y, active.def.ground(s.pos.x, s.pos.z, s.pos.y), 20, dt)

    const speed = Math.hypot(s.vel.x, s.vel.z)
    const since = (performance.now() - game.enteredAt) / 1000
    if (seat) s.facing = seat.face
    else if (stage === 'found' && tripTo?.kind === 'place' && !game.trip?.via && !s.manual) {
      const face = frontage ?? tripTo.place
      const dx = face.x - s.pos.x, dz = face.z - s.pos.z
      if (Math.hypot(dx, dz) > 0.1) s.facing = Math.atan2(dx, dz)
    }
    else if (speed > 0.15) s.facing = dampAngle(s.facing, Math.atan2(s.vel.x, s.vel.z), 12, dt)
    else if (talking) s.facing = dampAngle(s.facing, Math.atan2(talking.x - s.pos.x, talking.z - s.pos.z), 8, dt)
    else if (select) s.facing = dampAngle(s.facing, 0, 5, dt) // face the camera on the select screen
    else if (play && since < 1.6) s.facing = dampAngle(s.facing, Math.PI + yaw, 5, dt) // turn to face the street
    root.current.visible = true
    root.current.position.copy(s.pos)
    root.current.rotation.y = s.facing

    // --- animation -------------------------------------------------------
    avatar.current.speed = speed
    avatar.current.mode = speed < 0.35 ? 'idle' : speed < 4.6 ? 'walk' : 'run'
    avatar.current.sit = seat?.k ?? 0
    avatar.current.seat = seat?.h ?? 0
    player.facing = s.facing
    player.anim = avatar.current.mode
    player.sit = isSeated()

    // --- camera ----------------------------------------------------------
    const t = state.clock.elapsedTime
    if (cinematic && tracking) {
      // the locate shot: lift off, arc over the rooftops, land on them
      v.face.set(tracking.x - s.pos.x, 0, tracking.z - s.pos.z)
      const dist = v.face.length()
      v.face.normalize()
      v.goal.set(tracking.x - v.face.x * 6.5, tracking.y + 3.6, tracking.z - v.face.z * 6.5)
      v.head.set(tracking.x, tracking.y + 1.3, tracking.z)
      if (frontage?.height != null) {
        // Preview the landmark from its public approach, even when coming from behind.
        v.dir.set(tracking.x - frontage.x, 0, tracking.z - frontage.z).normalize()
        v.goal.set(tracking.x, tracking.y + 2.1, tracking.z)
        v.goal.addScaledVector(v.dir, Math.max(0, rayDistance(v.goal, v.dir, 5) - CAMERA_CLEARANCE))
        v.head.set(frontage.x, tracking.y + frontage.height, frontage.z)
      } else if (inside) {
        // a place inside a building: you stop on the pavement outside it. Back out from the place through
        // that spot, up over the street furniture, and look at the building (from where you are, the
        // line can cross a tower); a wall behind the street stops the camera short of it.
        v.dir.set(tracking.x - inside.x, 0, tracking.z - inside.z).normalize()
        v.dir.y = 0.75
        v.dir.normalize()
        v.goal.set(tracking.x, tracking.y + 1.6, tracking.z)
        v.goal.addScaledVector(v.dir, THREE.MathUtils.clamp(rayDistance(v.goal, v.dir, 11.9) - 0.4, 2, 11.5))
        v.head.set(inside.x, tracking.y + 3, inside.z)
      }
      if (stage === 'fly') {
        const k = ease(Math.min(1, stageT / FLY))
        v.mid.addVectors(s.flyFrom, v.goal).multiplyScalar(0.5)
        v.mid.y += 14 + dist * 0.3
        // quadratic bezier from, mid, goal
        v.p.copy(s.flyFrom).multiplyScalar((1 - k) * (1 - k)).addScaledVector(v.mid, 2 * (1 - k) * k).addScaledVector(v.goal, k * k)
        s.camPos.copy(v.p)
        s.lookAt.lerpVectors(s.flyLook, v.head, ease(Math.min(1, stageT / (FLY * 0.6))))
      } else {
        const a = THREE.MathUtils.clamp(stageT, 0, HOLD) * 0.25 // a stalled frame doesn't spin it round
        v.p.set(v.goal.x - tracking.x, 0, v.goal.z - tracking.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, a)
        s.camPos.set(tracking.x + v.p.x, v.goal.y, tracking.z + v.p.z)
        s.lookAt.copy(v.head)
      }
      camera.fov = damp(camera.fov, 50, 3, dt)
      camera.updateProjectionMatrix()
    } else if (talking) {
      // conversation framing: them on the left third, profile panel on the right
      v.face.set(s.pos.x - talking.x, 0, s.pos.z - talking.z).normalize()
      const rx = v.face.z
      const rz = -v.face.x
      // camera swings out to the side so you step out of the shot (under the panel)
      if (camera.aspect < 1) {
        // portrait phone: the profile is a bottom sheet — centre them in the top third
        // (camera swings off to the side so you don't stand between it and them)
        v.goal.set(talking.x + v.face.x * 6.2 - rx * 3.4, talking.y + 2.4, talking.z + v.face.z * 6.2 - rz * 3.4)
        v.head.set(talking.x - rx * 0.3, talking.y - 0.8, talking.z - rz * 0.3)
      } else {
        v.goal.set(talking.x + v.face.x * 3.5 - rx * 1.8, talking.y + 1.5, talking.z + v.face.z * 3.5 - rz * 1.8)
        v.head.set(talking.x + rx * 0.8, talking.y + 1.1, talking.z + rz * 0.8)
      }
      s.camPos.lerp(v.goal, 1 - Math.exp(-4 * dt))
      s.lookAt.lerp(v.head, 1 - Math.exp(-5 * dt))
      camera.fov = damp(camera.fov, 46, 4, dt)
      camera.updateProjectionMatrix()
    } else if (select) {
      // character-select framing: hero on the right, junction + metro behind
      // pulled back enough that your live nameplate preview fits in frame
      if (camera.aspect < 1) {
        // portrait phone: the creator is a bottom sheet — frame the character in the top half
        v.goal.set(s.pos.x, s.pos.y + 2.3, s.pos.z + 6.4)
        v.head.set(s.pos.x, s.pos.y - 0.55, s.pos.z)
      } else {
        v.goal.set(s.pos.x - 0.45, s.pos.y + 1.45, s.pos.z + 5.6)
        v.head.set(s.pos.x - 1.45, s.pos.y + 1.25, s.pos.z)
      }
      s.camPos.lerp(v.goal, 1 - Math.exp(-3 * dt))
      s.lookAt.lerp(v.head, 1 - Math.exp(-4 * dt))
      camera.fov = damp(camera.fov, 42, 3, dt)
      camera.updateProjectionMatrix()
    } else if (game.phase === 'intro') {
      const a = t * 0.05 + 0.5
      const [ox, oy, oz] = active.def.orbit
      const r = active.def.orbitR ?? 42
      v.goal.set(ox + Math.sin(a) * r, 23 + Math.sin(t * 0.13) * 2, oz + 2 + Math.cos(a) * r)
      if (!s.initialised) {
        s.camPos.copy(v.goal)
        s.initialised = true
      }
      s.camPos.lerp(v.goal, 1 - Math.exp(-2 * dt))
      s.lookAt.lerp(v.head.set(...active.def.orbit), 1 - Math.exp(-3 * dt))
    } else {
      // blend from the cinematic orbit (or a locate shot) into the follow cam
      const sinceStage = stage === 'walk' || stage === 'found' ? stageT : Infinity
      const blend = Math.min(since, sinceStage)
      const rate = THREE.MathUtils.lerp(2.2, 14, THREE.MathUtils.smoothstep(blend, 0, 2.2))
      // Looking up past -0.2 the ground would stop the orbit: keep the camera there and tilt the aim
      // from shoulder height instead, so the towers stay in view without clipping the avatar.
      const pitch = Math.max(-0.2, look.pitch)
      // seated, the camera settles down to your head on the seat
      const headY = seat ? THREE.MathUtils.lerp(1.5, seat.h + 0.85, seat.k) : 1.5
      v.anchor.set(s.pos.x, s.pos.y + headY, s.pos.z)
      v.head.copy(v.anchor).addScaledVector(v.right, 0.55)
      v.dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      const want = running && speed > 4 ? 4.6 : 3.9
      // Walking stops at WALK_RECT. The camera can orbit a shoulder beyond it until a wall intervenes.
      const hit = rayDistance(v.head, v.dir, want + 0.4)
      const dist = Math.max(0.9, Math.min(want, hit - CAMERA_CLEARANCE))
      v.goal.copy(v.head).addScaledVector(v.dir, dist)
      v.goal.y = Math.max(v.goal.y, s.pos.y + 0.4)
      v.head.y += dist * Math.tan(pitch - look.pitch)
      s.camPos.lerp(v.goal, 1 - Math.exp(-rate * dt))
      constrainFollowCamera(v.anchor, s.camPos, v.dir)
      s.lookAt.lerp(v.head, 1 - Math.exp(-Math.max(rate, 6) * 1.4 * dt))
      // Against a wall the shoulder can be farther from the eyes than the camera.
      // Blend into the player's view direction before the aim swings sideways.
      const clearance = s.camPos.distanceTo(v.anchor)
      if (clearance < 1.6) {
        v.goal.copy(s.camPos).addScaledVector(v.fwd, Math.cos(look.pitch))
        v.goal.y -= Math.sin(look.pitch)
        s.lookAt.lerp(v.goal, 1 - THREE.MathUtils.smoothstep(clearance, 0.9, 1.6))
        root.current.visible = clearance >= 0.65 || !!camOverride
      }
      camera.fov = damp(camera.fov, running && speed > 4 ? 60 : 56, 4, dt)
      camera.updateProjectionMatrix()
    }
    camera.position.copy(s.camPos)
    camera.lookAt(s.lookAt)
    if (camOverride) {
      camera.position.set(...camOverride.pos)
      camera.lookAt(...camOverride.at)
    }
    // The HUD projects resident labels before the renderer updates this matrix.
    camera.updateMatrixWorld()

    // --- who can I talk to? (closest person roughly in front of you; a seat nearer than them wins E; nobody mid-trip) ---
    if (play || onTrip) {
      const best = seat || useSit.getState().near ? null : (person?.id ?? null)
      if (best !== game.focusId) game.setFocus(best)
    }

    // --- landmark for the HUD ---------------------------------------------
    s.landmarkT -= dt
    if (s.landmarkT <= 0) {
      s.landmarkT = 0.3
      const nearEdge = Math.min(s.pos.x - w.minX, w.maxX - s.pos.x, s.pos.z - w.minZ, w.maxZ - s.pos.z) < 1
      const lm = nearEdge
        ? 'WALKABLE AREA ENDS HERE'
        : active.def.landmarks.find((l) => Math.hypot(l.x - s.pos.x, l.z - s.pos.z) < l.r)?.label ?? active.def.area
      if (lm !== game.landmark) game.setLandmark(lm)
    }
  })

  return (
    <group ref={root}>
      <Suspense fallback={null}>
        <Avatar
          id={characterId}
          look={avatarLook}
          state={avatar}
          onStep={() => {
            const p = st.current.pos
            footstep(charRef.current, p.x, p.y, p.z, avatar.current.mode === 'run', true)
          }}
        />
      </Suspense>
      {phase === 'create' && (
        <Html position={[0, 2.2, 0]} center zIndexRange={[20, 0]} wrapperClass="np-wrap">
          {local ? <GuestPlate /> : <DraftPlate />}
        </Html>
      )}
      {phase === 'play' && (local ? hasGuestName : statusOpen) && (
        <Html position={[0, 2.25, 0]} center zIndexRange={[20, 0]} wrapperClass="np-wrap">
          {local ? <GuestPlate /> : <MyStatusBubble />}
        </Html>
      )}
    </group>
  )
}

function GuestPlate() {
  const name = useGuestPlayer(s => s.draft?.name ?? (s.look ? s.name : ''))
  if (!name.trim()) return null
  return (
    <div className="np np--self" data-lod="near">
      <div className="np-name" dir="auto">{name.trim().toUpperCase()}</div>
      <div className="np-caret" />
    </div>
  )
}
