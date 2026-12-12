import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import { active, getDistrict } from '../../districts/active'
import { BODY_R, placesOn, standPoint } from '../../sit/places'
import { buildWalkGrid, findPath } from '../../nav'
import { nearbyColliderIds, resolveCircle } from '../../player/collision'
import { lanePose, projectToLane } from '../../traffic/lanes'
import { spawnTraffic, STEP, stepTraffic, VEHICLES } from '../../traffic/simulation'
import { tpTraffic } from './traffic'
import { WALK_RECT } from '../../../../shared/net/config'
import { TP_OSM } from './osm.generated'
import type { Pt } from '../osm'
import { Geo } from '../build'
import { insidePoly } from '../field'
import { buildPinnacle } from './Pinnacle'
import { occupants, marketOccupant } from './shopUnits'
import { TP_ID } from '.'
import { buildBuildingRasters, tpColliders, CRAIG_VERGE, HEROES, PARKED, TERRACE_CARS, BANQUETTES, DINING_DEPTH, BBQ_CORNER, SHOPHOUSES, STOPS, TP_SEATS, behind, curb, inWindow, stopPose } from './layout'

const parkBenches = TP_SEATS.filter(s => s.parkBench)
const tp = getDistrict(TP_ID)
active.def = tp

const blocked = (x: number, z: number) => tp.colliders.some((b) => b.min[1] < 1.6 && b.max[1] > 0.3 && x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2])

describe('Tanjong Pagar', () => {
  it('places Guiga at 134 Tanjong Pagar Road and the market at Block 6', () => {
    expect(occupants.get(String(BBQ_CORNER.b.id))?.place.name).toBe('Guiga Korean BBQ')
    expect(occupants.get('172814100')?.place.name).toBe('Buko Nero')
    for (const wrong of ['172814110', '172814101', '172814535']) expect(occupants.get(wrong)).toBeNull()
    expect(marketOccupant?.place.id).toBe('osm:w171975666')
    expect(marketOccupant?.place.name).toBe('Tanjong Pagar Plaza Market and Food Centre')
  })

  it('builds its shophouse rows from the map', () => {
    expect(SHOPHOUSES.length).toBeGreaterThan(300)
    expect(HEROES.length).toBeGreaterThan(30)
  })

  it('renders a continuous deck between each adjacent pair of Pinnacle towers at both levels', () => {
    const flats = new Geo()
    buildPinnacle(new Geo(), flats)
    const geometry = flats.build()
    const material = new MeshBasicMaterial()
    const mesh = new Mesh(geometry, material)
    const straightRuns: [from: string, to: string, a: Pt, b: Pt][] = [
      ['1A', '1B', [-283.9, -29.6], [-256.5, -30.6]],
      ['1B', '1C', [-232.1, -12], [-223, 4.5]],
      ['1C', '1D', [-208, 30.9], [-215.4, 70.8]],
      ['1D', '1E', [-242.4, 85.6], [-258.6, 98.2]],
      ['1E', '1F', [-271.6, 126.4], [-259.1, 165.5]],
      ['1F', '1G', [-248.9, 194.8], [-246.3, 212.5]],
    ]
    const check = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 0.11)
    try {
      for (const [from, to, [ax, az], [bx, bz]] of straightRuns) {
        const a = TP_OSM.buildings.find(b => b.street === 'Cantonment Road' && b.no === from)
        const b = TP_OSM.buildings.find(b => b.street === 'Cantonment Road' && b.no === to)
        if (!a || !b) throw new Error(`Expected mapped towers ${from} and ${to}`)
        const length = Math.hypot(bx - ax, bz - az)
        const dx = (bx - ax) / length, dz = (bz - az) / length
        const samples = Math.ceil(length / 1.5)
        const label = `${from} to ${to}`
        for (const across of [-2.8, 0, 2.8]) {
          const x = dz * across, z = -dx * across
          expect(insidePoly(ax + x, az + z, a.poly), label).toBe(true)
          expect(insidePoly(bx + x, bz + z, b.poly), label).toBe(true)
          for (let sample = 1; sample < samples; sample++) {
            const t = sample / samples
            for (const top of [79, 150.35]) {
              check.ray.origin.set(ax + (bx - ax) * t + x, top + 0.08, az + (bz - az) * t + z)
              expect(check.intersectObject(mesh), `${label} at ${top} m, sample ${sample}`).not.toHaveLength(0)
            }
          }
        }
      }
    } finally {
      geometry.dispose()
      material.dispose()
    }
  })

  it('puts the narrow front of 101 on Tanjong Pagar Road and keeps the barbecue restaurant open to Craig Road', () => {
    const front = HEROES.find(f => f.b.street === 'Tanjong Pagar Road' && f.b.no === '101')!
    expect(front.width).toBeLessThan(6)
    expect(front.out[0]).toBeLessThan(-0.95)
    expect(BBQ_CORNER.out[1]).toBeGreaterThan(0.95)
  })

  it('places both stops on their own kerb and a bench only at the heritage shelter', () => {
    const [west,east] = STOPS.map(stopPose)
    for (const p of [west,east]) {
      expect(inWindow(p.x,p.z)).toBe(true)
      expect(curb(p.x,p.z)).toBeGreaterThan(0)
    }
    expect(west.x).toBeLessThan(east.x)
    expect(TP_SEATS.filter(s => s.w > 1)).toEqual([
      expect.objectContaining({ x: west.x, z: west.z, yaw: west.yaw }),
      ...parkBenches,
    ])
  })

  it('leaves a standing position at every registered stool and bench place', () => {
    expect(tp.seats).toBe(TP_SEATS)
    const places = TP_SEATS.flatMap(placesOn)
    expect(places).toHaveLength(37)
    for (const place of places) expect(standPoint(place, tp.colliders)).not.toBeNull()
  })

  it('keeps a standing player in front of the rear banquettes', () => {
    const { o, ux, out } = BBQ_CORNER
    for (const { along, depth } of BANQUETTES) {
      const back = DINING_DEPTH - depth / 2
      expect(blocked(o[0] + ux[0] * along - out[0] * back, o[1] + ux[1] * along - out[1] * back)).toBe(true)
    }
    for (const place of TP_SEATS.flatMap(placesOn).filter(p => insidePoly(p.x, p.z, BBQ_CORNER.b.poly))) {
      const point = standPoint(place, tp.colliders)!
      expect(behind(BBQ_CORNER, ...point) + BODY_R).toBeLessThan(DINING_DEPTH - BANQUETTES[0].depth)
    }
  })

  it('keeps moving traffic off while its lane ends are visible and preserves the Craig zebra', () => {
    expect(tpTraffic.movingEnabled).toBe(false)
    const lane = tpTraffic.routes[1].lane
    const entry = lanePose(lane, 0), exit = lanePose(lane, lane.length)
    expect(entry.x).toBeCloseTo(WALK_RECT.tanjongpagar.minX)
    expect(exit.z).toBeCloseTo(WALK_RECT.tanjongpagar.minZ)
    expect(Math.cos(exit.yaw)).toBeLessThan(0)
    expect(lane.crossings.map(({ id }) => id)).toEqual([2601329608])
  })

  it.each([false, true])('yields to the standing pedestrian at the Craig bus corner (phone: %s)', (phone) => {
    const route = tpTraffic.routes[1]
    const person = new Vector3(-6.97924, 0, 17.53946)
    const original = person.clone()
    resolveCircle(person, 0.38)
    expect(person.distanceTo(original)).toBeLessThan(0.01)
    const fleet = spawnTraffic(route, phone)
    const bus = fleet.find((v) => v.kind === 'bus')!
    const crossing = projectToLane(route.lane, person).at
    // Place the pedestrian as the bus approaches with the turn ahead clear.
    for (let tick = 0; tick < 60 / STEP; tick++) {
      if (!bus.waiting && bus.at > crossing - 24 && bus.at < crossing - 23) break
      stepTraffic(route, fleet, [])
    }
    expect(bus.at).toBeGreaterThan(crossing - 24)
    expect(bus.at).toBeLessThan(crossing - 23)
    let yielded = false
    for (let tick = 0; tick < 12 / STEP; tick++) {
      stepTraffic(route, fleet, [person])
      if (bus.waiting) continue
      const pose = lanePose(route.lane, bus.at)
      const dx = person.x - pose.x, dz = person.z - pose.z
      const side = Math.abs(dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw))
      const along = Math.abs(dx * Math.sin(pose.yaw) + dz * Math.cos(pose.yaw))
      const clearance = Math.hypot(Math.max(0, side - VEHICLES.bus.width / 2), Math.max(0, along - VEHICLES.bus.length / 2))
      expect(clearance).toBeGreaterThanOrEqual(0.38 - 1e-6)
      if (bus.speed === 0 && bus.at < crossing && crossing - bus.at < 8) {
        yielded = true
        break
      }
    }
    expect(yielded).toBe(true)
    for (let tick = 0; tick < 5 / STEP; tick++) stepTraffic(route, fleet, [])
    expect(bus.at).toBeGreaterThan(crossing)
  })

  it('keeps both oriented bodies on their side of the Tanjong Pagar Road divider', () => {
    const paired = TP_OSM.roads.filter((r) => r.name === 'Tanjong Pagar Road' && r.oneway && r.lanes === 1)
    const divider = (z: number) => {
      const xs = paired.flatMap(({ pts }) => pts.slice(1).flatMap(([bx, bz], i) => {
        const [ax, az] = pts[i]
        return z >= Math.min(az, bz) && z < Math.max(az, bz) ? [ax + (bx - ax) * (z - az) / (bz - az)] : []
      }))
      return xs.length === 2 && Math.abs(xs[0] - xs[1]) < 9 ? (xs[0] + xs[1]) / 2 : undefined
    }
    for (const [index, { lane, fleet }] of tpTraffic.routes.entries()) {
      const { width, length } = fleet.includes('bus') ? VEHICLES.bus : VEHICLES.car
      let tested = 0
      for (let at = 0; at < lane.length; at += 0.15) {
        const pose = lanePose(lane, at)
        if (divider(pose.z) === undefined || Math.abs(Math.cos(pose.yaw)) < 0.8) continue
        const side = index === 0 ? 1 : -1
        // Sample both longitudinal edges of the footprint across the kink in the marked divider.
        for (let f = -length / 2; f <= length / 2 + 0.001; f += length / 20) for (const r of [-width / 2, width / 2]) {
          const x = pose.x + f * Math.sin(pose.yaw) + r * Math.cos(pose.yaw)
          const z = pose.z + f * Math.cos(pose.yaw) - r * Math.sin(pose.yaw)
          const mid = divider(z)
          if (mid === undefined) continue
          expect(side * (x - mid), `${lane.id} at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeGreaterThan(0.07)
          tested++
        }
      }
      expect(tested).toBeGreaterThan(1000)
    }
  })

  it('keeps the existing parking bays collidable with the moving bus in the through lane', () => {
    for (const { x, z } of [...PARKED, ...TERRACE_CARS]) expect(blocked(x, z)).toBe(true)
    expect(tpTraffic.routes[1].fleet).toContain('bus')
  })

  it('blocks each fin at number 120', () => {
    const f = HEROES.find(front => front.b.no === '120' && front.b.street === 'Tanjong Pagar Road')!
    for (const u of [0.12, f.width / 3, 2 * f.width / 3, f.width - 0.12]) {
      expect(blocked(f.o[0] + f.ux[0] * u, f.o[1] + f.ux[1] * u)).toBe(true)
    }
  })

  it('keeps a distinct seat in reach of every barbecue restaurant and void-deck hangout slot', () => {
    const places = TP_SEATS.flatMap(placesOn)
    for (const id of ['tp-kopitiam', 'tp-voiddeck']) {
      for (const [x,z] of tp.spots[id].slots) {
        const near = places.findIndex(p => Math.hypot(x-p.x,z-p.z) <= 1.1)
        expect(near,id).toBeGreaterThanOrEqual(0)
        places.splice(near,1)
      }
    }
  })

  it('starts you on the pavement, clear of every wall', () => {
    const { x, z } = tp.spawn
    expect(tp.surface(x, z)).not.toBe('asphalt')
    expect(blocked(x, z)).toBe(false)
  })

  it('keeps you out of the buildings but lets you walk the five-foot way', () => {
    const f = HEROES.find((h) => h.out[0] > 0.5 && h.width > 3 && h !== BBQ_CORNER)!
    const at = (u: number, d: number) => [f.o[0] + f.ux[0] * u - f.out[0] * d, f.o[1] + f.ux[1] * u - f.out[1] * d] as const
    const [ix, iz] = at(f.width / 2, f.depth - 2)
    expect(blocked(ix, iz)).toBe(true)
    const [ax, az] = at(f.width / 2, 1.0)
    expect(blocked(ax, az)).toBe(false)
    expect(tp.surface(ax, az)).toBe('kota')
  })

  it('leaves a clear strip of pavement between the Craig Road kerb and the planting', () => {
    for (const { x, z, hx, hz } of CRAIG_VERGE) {
      expect(blocked(x, z)).toBe(true)
      for (const dx of [-hx, 0, hx]) {
        const pavementZ = z - hz - 1.05
        expect(curb(x + dx, pavementZ)).toBeGreaterThan(0)
        expect(blocked(x + dx, pavementZ)).toBe(false)
      }
    }
  })

  it('can walk from the spawn to every hangout spot', () => {
    expect(Object.keys(tp.spots).length).toBeGreaterThanOrEqual(12)
    for (const [id, spot] of Object.entries(tp.spots))
      for (const [x, z] of spot.slots) {
        expect(inWindow(x,z), id).toBe(true)
        const path = findPath(tp.spawn.x,tp.spawn.z,x,z)
        expect(path,id).not.toBeNull()
        const end = path!.at(-1)!
        expect(Math.hypot(end[0]-x,end[1]-z), id).toBeLessThan(1.5)
      }
  })

  it('reaches every public edge, the portal approach and the two park benches', () => {
    const rect = WALK_RECT.tanjongpagar
    const approaches = [
      [rect.minX+0.6,46.4], [rect.maxX-0.6,121.4], [44.6,rect.minZ+0.6], [28.1,rect.maxZ-0.6],
      [tp.arrival.x,tp.arrival.z], ...parkBenches.map(b=>[b.x-1,b.z]),
    ]
    for (const [x,z] of approaches) {
      const path=findPath(tp.spawn.x,tp.spawn.z,x,z)
      expect(path).not.toBeNull()
      const end=path!.at(-1)!
      expect(Math.hypot(end[0]-x,end[1]-z)).toBeLessThan(1.3)
    }
    expect(findPath(tp.spawn.x,tp.spawn.z,-90,-140)).toBeNull()
  })

  it('keeps the whole title orbit above or outside the buildings', () => {
    const [x,,z] = tp.orbit
    for (let degree=0;degree<360;degree++) {
      const a=degree*Math.PI/180, r=tp.orbitR ?? 42
      const px=x+r*Math.sin(a), pz=z+2+r*Math.cos(a)
      expect(inWindow(px,pz)).toBe(true)
      expect(TP_OSM.buildings.some(b=>b.height>=21 && b.minHeight<=25 && insidePoly(px,pz,b.poly))).toBe(false)
    }
  })

  it('pushes a walker out of a wall', () => {
    const f = HEROES.find((h) => h !== BBQ_CORNER && h.depth > 8)!
    // just inside the shopfront, behind the five-foot way
    const p = { x: f.o[0] - f.out[0] * 2.4 + f.ux[0] * (f.width / 2), y: 0.15, z: f.o[1] - f.out[1] * 2.4 + f.ux[1] * (f.width / 2) }
    const v = { ...p, set() {} } as unknown as import('three').Vector3
    resolveCircle(v, 0.35)
    expect(Math.hypot(v.x - p.x, v.z - p.z)).toBeGreaterThan(0.5)
  })

  it('stays within a phone collider budget', () => {
    const grid = buildWalkGrid(tp)
    let peak = 0
    for (let x=grid.x; x<=grid.maxX; x+=6) for (let z=grid.z; z<=grid.maxZ; z+=6)
      peak = Math.max(peak, nearbyColliderIds(tp.colliders,x,z).length)
    expect(peak).toBeLessThan(900)
  })
})


it('preserves every building and five-foot-way raster cell', () => {
  const { solid, arcade } = buildBuildingRasters()
  expect(solid).toHaveLength(252096)
  expect(arcade).toHaveLength(252096)
  expect(createHash('sha256').update(solid).digest('hex')).toBe('c7f8db1fa0f10b51c63a7176b215d8ee21c73f1b6aeb2280c4895e32306c7cff')
  expect(createHash('sha256').update(arcade).digest('hex')).toBe('7ad80db7c569609864eacebd770ac9efb9df27c5eda684af6c6ffe3d08de4f67')
})

it('preserves the stock Tanjong Pagar layout boxes in order', () => {
  expect(tpColliders).toHaveLength(2252)
  expect(createHash('sha256').update(JSON.stringify(tpColliders)).digest('hex')).toBe('c5a65effa6ff2caa35cf0b43a9285a5ad7072ba7216f7f48828d124e95bd5a98')
})

it('walks to the signed market frontage and frames the bilingual board', () => {
  const district = getDistrict('tanjongpagar')
  active.def = district
  const market = marketOccupant!.place
  expect(market.arrivalLookAt).toEqual({ x: -23.48, z: 101.88, height: 5.55 })
  const end = findPath(district.spawn.x, district.spawn.z, market.x, market.z)?.at(-1)
  expect(end && Math.hypot(end[0] - market.x, end[1] - market.z)).toBeLessThan(0.6)
})
