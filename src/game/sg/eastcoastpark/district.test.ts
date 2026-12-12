import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'

vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))

import { active, getDistrict } from '../../districts/active'
import { approach, buildWalkGrid, findPath } from '../../nav'
import { insidePoly } from '../field'
import { chunkAt, CHUNK_COUNT, coastMap, crossSection, destinations, isWater, landEdge, linkway, paths, shops, shore, shoreZAt, surface, walk } from './layout'
import { tower } from './playgroundLayout'
import { basket, hut } from './raintree'
import { siglapFingerpost, siglapLamp } from './siglap'
import './index'

it('routes to every Area C destination', () => {
  const district = getDistrict('eastcoastpark')
  active.def = district
  for (const { x, z, name } of destinations) {
    expect(district.landmarks.find(l => Math.hypot(l.x - x, l.z - z) < l.r)?.label).toBe(name.toUpperCase())
    expect(approach(district.id, x, z)).toEqual([x, z])
    const route = findPath(district.spawn.x, district.spawn.z, x, z)
    const [endX, endZ] = route?.at(-1) ?? [Infinity, Infinity]
    expect(Math.hypot(endX - x, endZ - z)).toBeLessThan(0.55)
  }
  expect(paths.find(p => p.id === 455246818)?.kind).toBe('footway')
  expect(paths.find(p => p.id === 174718074)?.kind).toBe('cycleway')
})

it('locates each shop outside its solid frontage', () => {
  const district = getDistrict('eastcoastpark')
  expect(shops.map(shop => shop.name)).toEqual(['The Coffee Bean & Tea Leaf', 'Tash Tish Tosh', 'East Coast Commune', 'GoCycling'])
  for (const { x, z, arrivalLookAt: face } of shops) {
    expect(surface(x, z)).toBe('pavers')
    expect(coastMap.buildings.some(b => insidePoly(x, z, b.poly))).toBe(false)
    const wallX = face.x + (face.x - x) / 4, wallZ = face.z + (face.z - z) / 4
    expect(coastMap.buildings.some(b => insidePoly(wallX, wallZ, b.poly))).toBe(true)
    expect(approach(district.id, wallX, wallZ)).not.toEqual([wallX, wallZ])
  }
})

it('keeps the footpath open and closes the sea across chunk boundaries', () => {
  const district = getDistrict('eastcoastpark')
  expect(chunkAt(walk.minX)).toBe(0)
  expect(chunkAt(walk.maxX)).toBe(CHUNK_COUNT - 1)
  for (const x of [-230, -102, 26, 154, 282, 410]) {
    const pathZ = crossSection(paths[0].pts, x)
    expect(approach(district.id, x, pathZ)).toEqual([x, pathZ])
    const waterZ = crossSection(shore, x) + 0.5
    expect(isWater(x, waterZ)).toBe(true)
    if (waterZ < walk.maxZ) {
      expect(approach(district.id, x, waterZ)).toBeNull()
      expect(district.colliders.some(({ min, max }) => min[0] <= x && max[0] >= x && min[2] <= waterZ && max[2] >= waterZ)).toBe(true)
    }
  }
})

it('classifies the promenade, cycleway and sand across the coast', () => {
  for (const x of [-330, -202, 0, 120, 335]) {
    expect(surface(x, crossSection(paths[0].pts, x))).toBe('pavers')
    expect(surface(x, crossSection(paths[1].pts, x))).toBe('asphalt')
    const start = crossSection(landEdge, x)
    const end = crossSection(shore, x)
    expect(surface(x, start - 0.05)).toBe('grass')
    expect(surface(x, start + 0.05)).toBe('sand')
    expect(surface(x, end - 0.05)).toBe('sand')
    expect(surface(x, end + 0.05)).not.toBe('sand')
  }
})

it('joins the shops to the playground with grass beside the linkway', () => {
  const cos = Math.cos(linkway.yaw), sin = Math.sin(linkway.yaw)
  const floor = (along: number, across: number) =>
    surface(linkway.x + along * cos + across * sin, linkway.z - along * sin + across * cos)
  for (const sign of [-1, 1]) {
    expect(floor(sign * (linkway.length / 2 - 0.05), 0)).toBe('pavers')
    expect(floor(-20, sign * (linkway.width / 2 - 0.05))).toBe('pavers')
    expect(floor(-20, sign * (linkway.width / 2 + 0.05))).toBe('grass')
  }
  expect(floor(-linkway.length / 2 - 0.05, 0)).toBe('pavers')
  expect(floor(linkway.length / 2 + 0.05, 0)).toBe('pavers')
})

it('keeps the covered linkway and routes to open areas of both playgrounds and shelters', () => {
  const district = getDistrict('eastcoastpark')
  active.def = district
  for (let along = -linkway.length / 2; along <= linkway.length / 2; along += 0.5) {
    const x = linkway.x + along * Math.cos(linkway.yaw)
    const z = linkway.z - along * Math.sin(linkway.yaw)
    expect(approach(district.id, x, z)).toEqual([x, z])
  }
  for (const [x, z] of [[tower.x + 4, tower.z + 4], hut, [108, 1], [basket.x, basket.z + 2.1]]) {
    expect(surface(x, z)).toBe('pavers')
    expect(approach(district.id, x, z)).toEqual([x, z])
    const [endX, endZ] = findPath(district.spawn.x, district.spawn.z, x, z)?.at(-1) ?? [Infinity, Infinity]
    expect(Math.hypot(endX - x, endZ - z)).toBeLessThan(0.55)
  }
  expect(approach(district.id, tower.x, tower.z)).not.toEqual([tower.x, tower.z])
  expect(district.seats).toContain(basket)
})

it('shows the three breakwaters on the map and keeps them closed to travel', () => {
  const water = coastMap.areas.find(area => area.kind === 'water')
  expect(water).toBeDefined()
  if (!water) return
  for (const [x, z] of [[-370, 144], [-60, 124], [232, 119]]) {
    expect(insidePoly(x, z, water.poly)).toBe(false)
    expect(insidePoly(x, z + 15, water.poly)).toBe(true)
    expect(approach('eastcoastpark', x, z)).toBeNull()
  }
})

it('preserves the connector crossing and follows the asphalt through the east walk limit', () => {
  const district = getDistrict('eastcoastpark')
  const asphalt = paths.find(path => path.id === 174718074)
  expect(asphalt?.pts.at(-1)).toEqual([433.3, 73.9])
  for (const [x, z] of [[410.1, 66.5], [420, 69.66], [425, 71.25]]) {
    expect(surface(x, z)).toBe('asphalt')
    expect(approach(district.id, x, z)).toEqual([x, z])
  }
  expect(paths.find(path => path.id === 229864739)?.pts).toEqual([[410.1, 66.5], [411, 73.2]])
  expect(surface(410.55, 69.85)).toBe('pavers')
  expect(surface(414.4, 69.3)).toBe('asphalt')
  for (const { x, z } of [siglapFingerpost, siglapLamp]) {
    expect(surface(x, z)).toBe('grass')
    expect(approach(district.id, x, z)).not.toEqual([x, z])
  }
})


it('interpolates the sorted shoreline exactly at segment endpoints, neighbours and out-of-range points', () => {
  expect(shore.every(([x], i) => !i || x > shore[i - 1][0])).toBe(true)
  const samples = shore.flatMap(([x]) => [x - 1e-9, x, x + 1e-9])
  for (let x = -650; x <= 650; x += 0.0625) samples.push(x)
  expect(samples).toHaveLength(20987)
  expect(samples.find(x => !Object.is(shoreZAt(x), crossSection(shore, x)))).toBeUndefined()
  for (const [x] of shore) {
    const boundary = crossSection(shore, x) - 1
    expect(isWater(x, boundary)).toBe(false)
    expect(isWater(x, boundary + 1e-9)).toBe(true)
  }
})

it('preserves every East Coast Park walking-grid cell', () => {
  const { cells } = buildWalkGrid(getDistrict('eastcoastpark'))
  expect(cells).toHaveLength(269868)
  expect(createHash('sha256').update(cells).digest('hex')).toBe('9acfa74bda493f35d17fec2cd22eb0e93cb8a0393edaf575d19af8eec7663a3b')
})
