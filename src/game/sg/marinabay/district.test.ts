import { placesOf } from '../places'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { Color, Vector3 } from 'three'
import { MB } from './palette'

vi.mock('@/lib/palette', () => import('../../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import { active, getDistrict } from '../../districts/active'
import { placesOn, standPoint } from '../../sit/places'
import { buildLane, lanePose } from '../../traffic/lanes'
import { WALK_RECT } from '../../../../shared/net/config'
import { mbTraffic } from './traffic'
import { MB_OSM } from './osm.generated'
import { ARRIVE } from '../../travel/trip'
import { approach, buildWalkGrid, findPath, NAV_CELL, reachable } from '../../nav'
import { colliders, driveWalks, FOUNTAIN, isWater, parkSign, jubilee, nearShore, plazaHeight } from './layout'
import { fullertonFrontages, shopUnits, starbucksBay } from './frontageLayout'
import { brewerkz, jypsy, jypsyStep, ramp, rampRise, terracePoint, terraceYaw } from './terraceLayout'
import { constrainFollowCamera, resolveCircle } from '../../player/collision'
import { contours, insidePoly, islands, ringArea } from '../field'
import { pathEdges } from '../build'
import { parkedColliders, VEHICLES } from '../../traffic/simulation'
import { BRIDGE_WAYS, DECK_DEPTH, DRIVE_WAYS, driveDeckSections } from './roadGrade'
import './index'

const district = getDistrict('marinabay')
const blocked = (x: number, z: number) => district.colliders.some((b) => b.min[0] <= x && x < b.max[0] && b.min[2] <= z && z < b.max[2])

describe('Merlion Park', () => {
  it('keeps the camera below the west deck and inside the quay rail without blocking a walk', () => {
    active.def = district
    const anchor = new Vector3(-74.92, 1.5, -20)
    const camera = new Vector3(-77.64, 4.3, -19.45)
    constrainFollowCamera(anchor, camera, new Vector3())
    expect(camera.y).toBeLessThan(3.74)
    expect(camera.y).toBeGreaterThan(2)
    const lower = new Vector3(-74.92, 0, -20)
    resolveCircle(lower, 0.38)
    expect(lower.toArray()).toEqual([-74.92, 0, -20])
    camera.set(-15.62, 1.04, -17.15)
    constrainFollowCamera(anchor.set(-12, 1.5, -16), camera, new Vector3())
    expect(camera.x).toBeGreaterThan(-15.4)
  })

  it('leaves the approach ramp clear of the adjacent tree', () => {
    expect(blocked(-41, 9)).toBe(false)
    expect(blocked(-37.5, 9)).toBe(true)
  })

  it('ends a Merlion Fountain walk on the dry plaza facing the statue', () => {
    const fountain = placesOf('marinabay').find(p => p.name === 'Merlion Fountain')!
    expect(plazaHeight(fountain.x, fountain.z)).toBe(0)
    expect(approach('marinabay', fountain.x, fountain.z)).toEqual([fountain.x, fountain.z])
    expect(fountain.arrivalLookAt).toEqual({ x: FOUNTAIN[0], z: FOUNTAIN[1], height: 4.3 })
  })

  it('walks from One Fullerton to the marked Merlion Park entrance facing the sign', () => {
    active.def = district
    const park = placesOf('marinabay').find(p => p.name === 'Merlion Park')!
    expect(Math.hypot(park.x - parkSign[0], park.z - parkSign[1])).toBeLessThan(5)
    expect(park.arrivalLookAt).toEqual({ x: parkSign[0], z: parkSign[1] })
    expect(approach('marinabay', park.x, park.z)).toEqual([park.x, park.z])
    expect(findPath(-52, 183, park.x, park.z)).not.toBeNull()
  })

  it('preserves water classifications across the collider raster and the bridge edges', () => {
    const { minX, minZ, maxX, maxZ } = WALK_RECT.marinabay
    const raster: number[] = []
    for (let z = minZ + 0.25; z < maxZ; z += 0.5) {
      for (let x = minX + 0.25; x < maxX; x += 0.5) raster.push(Number(isWater(x, z)))
    }
    const edges: number[] = []
    const decks = driveWalks.map(path => {
      const ring = pathEdges(path, 1.82)
      return [...ring.map(pair => pair[0]), ...ring.map(pair => pair[1]).reverse()]
    })
    for (const path of [jubilee, ...decks]) {
      for (const [i, [x, z]] of path.entries()) {
        const next = path[(i + 1) % path.length]
        for (const fraction of [0, 0.5, 1]) {
          for (const dx of [0, 1e-8, -1e-8, 2.5, -2.5]) {
            for (const dz of [0, 1e-8, -1e-8, 2.5, -2.5]) {
              edges.push(Number(isWater(x + fraction * (next[0] - x) + dx, z + fraction * (next[1] - z) + dz)))
            }
          }
        }
      }
    }
    const digest = (values: number[]) => createHash('sha256').update(Uint8Array.from(values)).digest('hex')
    expect(raster).toHaveLength(506680)
    expect(digest(raster)).toBe('cbe0d8357792639184abb9395c60b485d025607ecee57628054c1d70dd3b64ac')
    expect(edges).toHaveLength(4275)
    expect(digest(edges)).toBe('cb1011481b3dd7370932165b4f42ad617c9b789ba6cf908655b20536ac184f7c')
  })

  it.each([
    [false, 'b37ce141d02fb5c72d90af15d048c671d10cdabcc5624c6ca791da41e0b03957'],
    [true, 'a3216d74f96ca11c54e65cdd2902ac0f9eaecb3af3858d6d4ef9d489ddcf4837'],
  ] as const)('preserves the whole walking grid (lower layer %s)', (lower, hash) => {
    expect(createHash('sha256').update(buildWalkGrid(district, lower).cells).digest('hex')).toBe(hash)
  })

  it('keeps the inlay on the plaza and seats the bayside posts on the lowest Merlion tread', async () => {
    const { groundGeometry } = await import('./Promenade')
    const meshes = groundGeometry()
    try {
      const stripe = meshes.inlay.getAttribute('position')
      let suspended = 0
      for (let i = 0; i < stripe.count; i++) {
        const x = stripe.getX(i), z = stripe.getZ(i)
        if (plazaHeight(x, z) < stripe.getY(i) - 0.02) suspended++
      }
      expect.soft(suspended).toBe(0)
      const pos = meshes.rails.getAttribute('position'), color = meshes.rails.getAttribute('color')
      const base = new Color(MB.postBase).getHex()
      const heights = []
      for (let i = 0; i < pos.count; i++) {
        if (pos.getX(i) < 8 || pos.getX(i) > 11 || pos.getZ(i) < -12 || pos.getZ(i) > -3) continue
        if (new Color().fromBufferAttribute(color, i).getHex() === base) heights.push(pos.getY(i))
      }
      expect(heights.length).toBeGreaterThan(0)
      expect(Math.max(...heights)).toBeLessThanOrEqual(plazaHeight(9.16, -2.82) + 0.1)
    } finally {
      Object.values(meshes).forEach(mesh => mesh.dispose())
    }
  })

  it('preserves all seven promenade meshes and their attribute and index buffers', async () => {
    const { groundGeometry } = await import('./Promenade')
    const meshes = groundGeometry()
    try {
      const buffers = Object.entries(meshes).flatMap(([name, geometry]) =>
        Object.entries({ ...geometry.attributes, index: geometry.index }).flatMap(([key, attr]) => {
          if (!attr) return []
          const bytes = new Uint8Array(attr.array.buffer, attr.array.byteOffset, attr.array.byteLength)
          return [[name, key, attr.itemSize, attr.count, createHash('sha256').update(bytes).digest('hex')]]
        }))
      expect(Object.keys(meshes)).toHaveLength(7)
      expect(buffers).toHaveLength(25)
      // Vitest runs in Node. Its stock rail normals differ from Chromium's.
      expect(createHash('sha256').update(JSON.stringify(buffers)).digest('hex')).toBe(
        'bc08c46ce26d110cabaa6d0854d138e81b31fe85b6ba4669570fee6a12b8c914',
      )
    } finally {
      Object.values(meshes).forEach(mesh => mesh.dispose())
    }
  })

  it('preserves every collider bound and movement-only flag in stock order', () => {
    const boxes = colliders()
    expect(boxes).toHaveLength(4857)
    const digest = createHash('sha256').update(JSON.stringify(boxes)).digest('hex')
    expect(digest).toBe('bd58fc68f533a4c4fbdcff321b567e7577e7b81d234d4460f476b3b03aad8c87')
  })

  it('reads the hotel towers, bridge and museum from the unturned map', () => {
    expect(MB_OSM.rotation).toBe(0)
    for (const id of [116801004, 172307472, 172307471]) expect(MB_OSM.buildings.find(b => b.id === id)!.height).toBeGreaterThan(150)
    expect(MB_OSM.buildings.some(b => b.id === 261191086)).toBe(true)
    expect(MB_OSM.roads.some(r => r.name === 'Jubilee Bridge')).toBe(true)
  })
  it('keeps moving traffic off at the open lane ends and preserves the deck grade and crossings', () => {
    expect(mbTraffic.movingEnabled).toBe(false)
    const [south, north] = mbTraffic.routes.map(({ lane }) => lane)
    const rect = WALK_RECT.marinabay
    expect(lanePose(south, 0)).toMatchObject({ z: -95, y: 4 })
    expect(lanePose(south, south.length).z).toBeCloseTo(190)
    expect(lanePose(north, 0).x).toBeCloseTo(rect.minX)
    expect(lanePose(north, north.length)).toMatchObject({ z: -95, y: 4 })
    expect(south.crossings.map(({ id }) => id)).toEqual([2466494350])
    expect(north.crossings.map(({ id }) => id)).toEqual([5136107116])
    for (const { x, z } of mbTraffic.parked) {
      expect(isWater(x, z)).toBe(false)
      expect(blocked(x, z)).toBe(true)
    }
  })

  it('keeps the One Fullerton public walk accessible up to the corrected quay', () => {
    for (const [x, z] of [[-39.45, 166.37], [-32.6, 147.6]]) {
      expect(isWater(x, z)).toBe(false)
      expect(blocked(x - 1, z)).toBe(false)
      expect(isWater(x + 2, z)).toBe(true)
      expect(blocked(x + 2, z)).toBe(true)
    }
  })

  it('leaves no walkable dry point under a low ramp deck', () => {
    let checked = 0
    const { minX, minZ } = WALK_RECT.marinabay
    for (const { id, pts, width } of MB_OSM.roads) {
      if (!DRIVE_WAYS.has(id)) continue
      for (const { ring, heights } of driveDeckSections(pts, BRIDGE_WAYS.has(id) ? Math.max(6, width) : width)) {
        const [[ax, az], [bx, bz]] = ring
        const dx = bx - ax, dz = bz - az
        const startX = Math.floor((Math.min(...ring.map(p => p[0])) - minX) / NAV_CELL)
        const startZ = Math.floor((Math.min(...ring.map(p => p[1])) - minZ) / NAV_CELL)
        for (let x = minX + (startX + 0.5) * NAV_CELL; x < Math.max(...ring.map(p => p[0])); x += NAV_CELL) {
          for (let z = minZ + (startZ + 0.5) * NAV_CELL; z < Math.max(...ring.map(p => p[1])); z += NAV_CELL) {
            if (!insidePoly(x, z, ring) || isWater(x, z)) continue
            const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)
            const ground = district.ground(x, z)
            const deck = heights[0] + (heights[1] - heights[0]) * t - DECK_DEPTH
            const clearance = deck - ground
            if (clearance < 0.3 || clearance >= 2.3) continue
            expect(approach('marinabay', x, z), `low deck at ${x}, ${z}`).not.toEqual([x, z])
            expect(district.colliders.some(({ min, max }) => min[0] <= x && x <= max[0] && min[2] <= z && z <= max[2] &&
              min[1] <= ground + 1.6 && max[1] >= ground + 0.3)).toBe(true)
            checked++
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100)
  })

  it('fits parked-car boxes within 0.3 m of the rendered body', () => {
    for (const car of mbTraffic.parked) {
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
      for (const { min, max } of parkedColliders([car])) {
        for (const x of [min[0], max[0]]) for (const z of [min[2], max[2]]) {
          const side = Math.abs((x - car.x) * c - (z - car.z) * s)
          const along = Math.abs((x - car.x) * s + (z - car.z) * c)
          expect(Math.hypot(Math.max(0, side - VEHICLES.car.width / 2), Math.max(0, along - VEHICLES.car.length / 2)))
            .toBeLessThan(0.3)
        }
      }
    }
  })

  it('interprets the raw reverse one-way while skipping its underground parking aisle', () => {
    const snapshot: { elements: { type: string; id: number; tags?: Record<string, string> }[] } = JSON.parse(
      readFileSync(new URL('../../../../scripts/osm/data/marinabay.snapshot.json', import.meta.url), 'utf8'),
    )
    const id = 1545634125
    const tags = snapshot.elements.find((e) => e.type === 'way' && e.id === id)?.tags
    expect(tags?.tunnel).toBe('yes')
    expect(MB_OSM.roads.some((r) => r.id === id)).toBe(false)
    const oneway = tags?.oneway
    if (oneway !== '-1') throw new Error(`Expected reverse one-way for OSM ${id}`)
    const road = { ...MB_OSM.roads[0], id, kind: 'service', width: 4.5, lanes: 1, pts: [[0, 10], [0, 45]] } satisfies typeof MB_OSM.roads[number]
    const lane = buildLane('reverse-aisle-fixture', [road], [{ id, oneway }], [], WALK_RECT.marinabay)
    expect(lanePose(lane, 0).z).toBe(45)
    expect(lanePose(lane, lane.length).z).toBe(10)
  })

  it('paves the dry portion of the sampled shore', () => {
    const land = islands(contours(nearShore)).reduce((sum, i) => sum + ringArea(i.outer) + i.holes.reduce((a, h) => a + ringArea(h), 0), 0)
    const dryArea = nearShore.d.reduce((n, d) => n + Number(d > 0), 0) * nearShore.cell ** 2
    expect(Math.abs(land - dryArea) / land).toBeLessThan(0.03)
  })
  it('keeps the bay closed beside the statue and the bridge landing open', () => {
    expect(isWater(16, 2)).toBe(true)
    expect(blocked(16.5, 2.5)).toBe(true)
    expect(blocked(...FOUNTAIN)).toBe(true)
    expect(isWater(-6, -32)).toBe(false)
    expect(blocked(-6.1, -32.2)).toBe(false)
  })
  it('collides at the rotated kiosk end and leaves no floating sidewalk past the deck', () => {
    expect(blocked(6.51, 36.5)).toBe(true)
    expect(plazaHeight(-21.38, -109)).toBe(0)
  })
  it('lets the player climb the recessed Fullerton terrace and stops at the shopfront', () => {
    active.def = district
    const edge = fullertonFrontages[0]
    const along = edge.length * 1.5 / edge.bayCount
    const [x, z] = edge.at(along, 0.75)
    const player = new Vector3(x, 0, z)
    for (let i = 0; i < 32; i++) {
      player.x -= 0.1 * Math.sin(edge.yaw)
      player.z -= 0.1 * Math.cos(edge.yaw)
      resolveCircle(player, 0.38)
      player.y = plazaHeight(player.x, player.z)
    }
    const [glassX, glassZ] = edge.at(along, -1.45)
    expect(player.y).toBeCloseTo(0.54)
    expect(Math.hypot(player.x - glassX, player.z - glassZ)).toBeLessThan(0.7)
    expect(Math.hypot(player.x - glassX, player.z - glassZ)).toBeGreaterThan(0.15)
  })
  it('stops the player at the rounded planter rim and the lookout lamp', () => {
    active.def = district
    const player = new Vector3(-34, 0, 0)
    for (let i = 0; i < 60; i++) {
      player.x += 0.05
      resolveCircle(player, 0.38)
    }
    expect(player.x).toBeCloseTo(-33.23, 1)
    player.set(-32.8, 0, -1.8)
    resolveCircle(player, 0.38)
    expect(player.toArray()).toEqual([-32.8, 0, -1.8])

    player.set(26, 0, -23)
    for (let i = 0; i < 40; i++) {
      player.x += 0.05
      resolveCircle(player, 0.38)
    }
    expect(player.x).toBeCloseTo(26.44, 2)
  })
  it('lets a visitor stand up from every waterfront seat and reach the fountain', () => {
    active.def = district
    for (const place of district.seats!.flatMap(placesOn)) {
      const stand = standPoint(place, district.colliders)
      expect(stand, JSON.stringify(place)).not.toBeNull()
      expect(blocked(...stand!)).toBe(false)
      expect(isWater(...stand!)).toBe(false)
      expect(findPath(district.spawn.x, district.spawn.z, ...stand!)).not.toBeNull()
    }
    expect(reachable('marinabay', ...FOUNTAIN)).toBe(true)
    expect(reachable('marinabay', 698, 343)).toBe(false)
  })
  it('connects the waterfront and both bridge sidewalks while closing the open water between them', () => {
    for (const [x, z] of [[-30, -60], [-70, -60], [-14, -85], [-52, 183]]) {
      expect(approach('marinabay', x, z)).toEqual([x, z])
    }
    expect(reachable('marinabay', -38, -60)).toBe(false)
    expect(isWater(-38, -60)).toBe(true)
  })
  it('lets a visitor reach the far Jubilee Bridge landing from Merlion Park', () => {
    active.def = district
    for (const [x, z] of [[-13.49, -86.78], [3.98, -179.58], [43.7, -244.15], [58.08, -244.45], [102.41, -232.01], [-56.01, 197.78]]) {
      expect(approach('marinabay', x, z)).toEqual([x, z])
      expect(findPath(district.spawn.x, district.spawn.z, x, z)).not.toBeNull()
    }
  })
  it('lets a visitor walk to Jubilee Bridge from the lowest dry Merlion Park step', () => {
    active.def = district
    const start = [11.12, 11.69] as const
    const bridge = [-12.89, -109.61] as const
    expect(isWater(...start)).toBe(false)
    const path = findPath(...start, ...bridge)
    expect(path?.[0]).toEqual(start)
    const [x, z] = path!.at(-1)!
    expect(Math.hypot(x - bridge[0], z - bridge[1])).toBeLessThan(NAV_CELL)

    expect(isWater(11.5, start[1])).toBe(true)
    expect(findPath(11.5, start[1], ...bridge)).toBeNull()
  })
  it('raises the walkable Jubilee deck between its low landings', () => {
    const entry = plazaHeight(-3.6, -18)
    const crest = plazaHeight(-11.9, -126)
    const exit = plazaHeight(42.7, -243)
    expect(entry).toBeLessThan(0.2)
    expect(crest).toBeGreaterThan(3)
    expect(exit).toBeLessThan(0.2)
  })
  it('has clear paths from the arrival to the portal and every resident slot', () => {
    active.def = district
    const { x, z } = district.arrival
    expect(blocked(x, z)).toBe(false)
    for (const [tx, tz] of [[district.portal.x, district.portal.z], ...Object.values(district.spots).flatMap((s) => s.slots)]) {
      expect(isWater(tx, tz)).toBe(false)
      expect(blocked(tx, tz), `${tx}, ${tz}`).toBe(false)
      expect(findPath(x, z, tx, tz)).not.toBeNull()
    }
  })
  it('routes across the dry quay and up or down the sidewalk ramps on foot', () => {
    active.def = district
    const follow = (start: [number, number, number], end: [number, number, number]) => {
      const [x, y, z] = start
      const [tx, ty, tz] = end
      const feet = new Vector3(x, y, z)
      const path = findPath(x, z, tx, tz, y, ty)
      expect(path).not.toBeNull()
      const bridges = district.footbridges!
      for (const [bx, bz] of path!.slice(1)) {
        for (let step = 0; Math.hypot(bx - feet.x, bz - feet.z) > 0.6; step++) {
          expect(step, JSON.stringify({ start, end, feet, bx, bz })).toBeLessThan(2000)
          const dist = Math.hypot(bx - feet.x, bz - feet.z)
          feet.x += (bx - feet.x) / dist * 0.12
          feet.z += (bz - feet.z) / dist * 0.12
          resolveCircle(feet, 0.38)
          expect(bridges.lowerClosed(feet.x, feet.z) && bridges.deckAt(feet.x, feet.z, feet.y) < 0).toBe(false)
          const next = district.ground(feet.x, feet.z, feet.y)
          expect(Math.abs(next - feet.y)).toBeLessThan(0.61)
          feet.y = next
        }
      }
      expect(Math.hypot(feet.x - tx, feet.z - tz)).toBeLessThan(1.5)
      expect(feet.y).toBeCloseTo(ty)
    }
    for (const [x, z, tx] of [[-42.5, -10, -30], [-82, -20, -70]]) {
      follow([x, 0, z], [tx, 4, -60])
      follow([tx, 4, -60], [x, 0, z])
    }
    // The dry shoreline stop shares a 0.75 m cell with water. Trips must work both ways.
    follow([-39.09, 0, -10], [-42.5, 0, -10])
    follow([-42.5, 0, -10], [-39.09, 0, -10])
    follow([-82, 0, -20], [-70, 0, -20])
    follow([-70, 0, -20], [-82, 0, -20])
  })
})

it('walks from the park to the One Fullerton terrace and passage entrances', () => {
  active.def = district
  const places = placesOf('marinabay')
  for (const name of ['Brewerkz', 'Jypsy', 'Shake Shack', 'Starbucks']) {
    const destinations = places.filter(p => p.name === name && p.x > -70 && p.x < -25 && p.z > 80 && p.z < 200)
    expect(destinations, name).toHaveLength(1)
    const [{ x, z }] = destinations
    expect(approach('marinabay', x, z), name).toEqual([x, z])
    expect(findPath(district.spawn.x, district.spawn.z, x, z), name).not.toBeNull()
  }
})

it('supports the ramp and first Jypsy tread while leaving both approaches open', () => {
  const foot = terracePoint(brewerkz, ramp.x, ramp.length - 0.01)
  const top = terracePoint(brewerkz, ramp.x, 0.01)
  expect(plazaHeight(...foot)).toBeCloseTo(0)
  expect(plazaHeight(...top)).toBeCloseTo(rampRise)
  expect(blocked(...top)).toBe(false)
  expect(blocked(...terracePoint(brewerkz, ramp.x + ramp.width / 2, ramp.length / 2))).toBe(true)
  const step = terracePoint(jypsy, jypsyStep.x + jypsyStep.depth / 2, jypsyStep.z)
  expect(plazaHeight(...step)).toBeCloseTo(jypsyStep.rise)
  expect(blocked(...step)).toBe(false)
})

it('keeps terrace arrivals on the promenade and the Starbucks stop beside its sign', () => {
  const places = placesOf('marinabay')
  const brew = places.find(p => p.id === 'osm:n9061690317')!
  const end = terracePoint(brewerkz, ramp.x, ramp.length)
  const beyondRail = (brew.x - end[0]) * Math.sin(terraceYaw) + (brew.z - end[1]) * Math.cos(terraceYaw)
  expect(beyondRail).toBeGreaterThan(ARRIVE)
  const deckStop = places.find(p => p.name === 'Jypsy')!
  const beyondDeck = (deckStop.x - jypsy.x) * Math.sin(terraceYaw) + (deckStop.z - jypsy.z) * Math.cos(terraceYaw)
  expect(beyondDeck).toBeGreaterThan(ARRIVE)
  for (const { min, max } of district.colliders) {
    const dx = Math.max(min[0] - deckStop.x, 0, deckStop.x - max[0])
    const dz = Math.max(min[2] - deckStop.z, 0, deckStop.z - max[2])
    expect(Math.hypot(dx, dz)).toBeGreaterThan(ARRIVE)
  }
  const [stepX, stepZ] = terracePoint(jypsy, jypsyStep.x, jypsyStep.z)
  expect(deckStop.arrivalLookAt).toEqual({ x: stepX, z: stepZ })
  const starbucks = places.find(p => p.id === 'osm:n6385322085')!
  const bay = shopUnits.find(b => b.key === starbucksBay)!
  const x = bay.x + Math.cos(bay.yaw) * bay.w * 0.28 + Math.sin(bay.yaw) * 0.09
  const z = bay.z - Math.sin(bay.yaw) * bay.w * 0.28 + Math.cos(bay.yaw) * 0.09
  expect(Math.hypot(starbucks.x - x, starbucks.z - z)).toBeLessThan(2.1)
})
