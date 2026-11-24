import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../../shared/net/config'))
import { active, getDistrict } from '../../districts/active'
import { BODY_R, placesOn, standPoint } from '../../sit/places'
import { buildWalkGrid, findPath } from '../../nav'
import { nearbyColliderIds, resolveCircle } from '../../player/collision'
import { lanePose } from '../../traffic/lanes'
import { tpTraffic } from './traffic'
import { WALK_RECT } from '../../../../shared/net/config'
import { TP_OSM } from './osm.generated'
import { insidePoly } from '../field'
import { occupants, marketOccupant } from './shopUnits'
import { TP_ID } from '.'
import { HEROES, PARKED, TERRACE_CARS, BANQUETTES, DINING_DEPTH, BBQ_CORNER, SHOPHOUSES, STOPS, TP_SEATS, behind, curb, inWindow, stopPose } from './layout'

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
    expect(marketOccupant?.place.name).toBe('Tanjong Pagar Market And Food Centre')
  })

  it('builds its shophouse rows from the map', () => {
    expect(SHOPHOUSES.length).toBeGreaterThan(300)
    expect(HEROES.length).toBeGreaterThan(30)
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

  it('routes northbound traffic over the Craig zebra and out at the north edge', () => {
    const lane = tpTraffic.routes[1].lane
    const entry = lanePose(lane, 0), exit = lanePose(lane, lane.length)
    expect(entry.x).toBeCloseTo(WALK_RECT.tanjongpagar.minX)
    expect(exit.z).toBeCloseTo(WALK_RECT.tanjongpagar.minZ)
    expect(Math.cos(exit.yaw)).toBeLessThan(0)
    expect(lane.crossings.map(({ id }) => id)).toEqual([2601329608])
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
