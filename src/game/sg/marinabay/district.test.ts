import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import { active, getDistrict } from '../../districts/active'
import { placesOn, standPoint } from '../../sit/places'
import { buildLane, lanePose } from '../../traffic/lanes'
import { WALK_RECT } from '../../../../shared/net/config'
import { mbTraffic } from './traffic'
import { MB_OSM } from './osm.generated'
import { approach, findPath, NAV_CELL, reachable } from '../../nav'
import { FOUNTAIN, isWater, nearShore } from './layout'
import { contours, insidePoly, islands, ringArea } from '../field'
import { parkedColliders, VEHICLES } from '../../traffic/simulation'
import { BRIDGE_WAYS, DECK_DEPTH, DRIVE_WAYS, driveDeckSections } from './roadGrade'
import './index'

const district = getDistrict('marinabay')
const blocked = (x: number, z: number) => district.colliders.some((b) => b.min[0] <= x && x < b.max[0] && b.min[2] <= z && z < b.max[2])

describe('Merlion Park', () => {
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
    expect(lanePose(south, 0)).toMatchObject({ z: rect.minZ, y: 4 })
    expect(lanePose(south, south.length).z).toBeCloseTo(rect.maxZ)
    expect(lanePose(north, 0).x).toBeCloseTo(rect.minX)
    expect(lanePose(north, north.length)).toMatchObject({ z: rect.minZ, y: 4 })
    expect(south.crossings.map(({ id }) => id)).toEqual([2466494350])
    expect(north.crossings.map(({ id }) => id)).toEqual([5136107116])
    for (const { x, z } of mbTraffic.parked) {
      expect(isWater(x, z)).toBe(false)
      expect(blocked(x, z)).toBe(true)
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
})
