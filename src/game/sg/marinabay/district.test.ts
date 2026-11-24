import { describe, expect, it, vi } from 'vitest'

vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import { active, getDistrict } from '../../districts/active'
import { placesOn, standPoint } from '../../sit/places'
import { approach, findPath, reachable } from '../../nav'
import { FOUNTAIN, isWater, nearShore } from './layout'
import { contours, islands, ringArea } from '../field'
import { MB_OSM } from './osm.generated'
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
