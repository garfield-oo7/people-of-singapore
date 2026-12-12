import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import { inWalk } from '../../../shared/net/config'
import { getDistrict } from '../districts/active'
import '../districts'
import { approach } from '../nav'
import { geomOf } from '../map/data'
import { allBox, clampView, fitView, layoutPins, limitsFor, pinsOf, regionBox, toScreen } from '../map/model'
import type { OsmDistrict } from './osm'
import { classify, placesOf } from './places'
import { pavilions } from './raffles/layout'
import { MB_OSM } from './marinabay/osm.generated'
import { RAFFLES_OSM } from './raffles/osm.generated'
import { MB_PLACES } from './marinabay/places.generated'
import { RAFFLES_PLACES } from './raffles/places.generated'
import { TP_OSM } from './tanjongpagar/osm.generated'
import { TP_PLACES } from './tanjongpagar/places.generated'

const OSM_PLACES = { marinabay: MB_PLACES, raffles: RAFFLES_PLACES, tanjongpagar: TP_PLACES }

// The city map names every real place, businesses included (owner, 2026-11-24): what OpenStreetMap
// names in the district's mapped extent, plus the places the district builds by hand.

const PLACE_TAGS = new Set(['name', 'name:zh', 'amenity', 'shop', 'office', 'tourism', 'leisure', 'historic', 'railway', 'public_transport', 'highway', 'ref', 'building', 'building:levels', 'height', 'heritage', 'wikidata'])

describe('whole district on portrait maps', () => {
  it.each([
    ['marinabay', 362, 698, 'ArtScience Museum'],
    ['eastcoastpark', 332, 698, 'Siglap Park Connector'],
    ['eastcoastpark', 292, 410, 'Siglap Park Connector'],
    ['kampongglam', 332, 698, 'Sultan Mosque'],
    ['joochiat', 332, 698, 'Koon Seng Road'],
    ['tiongbahru', 332, 698, 'Tiong Bahru Market'],
    ['sentosa', 332, 698, 'Palawan Beach'],
    ['sentosa', 292, 410, 'Palawan Viewing Towers'],
  ] as const)('shows PORTAL and the landmark in %s at %i × %i', (district, w, h, landmark) => {
    const { walk, portal, reach } = geomOf(district)
    const pins = pinsOf(placesOf(district), portal, walk, () => false, reach)
    const size = { w, h }
    const limits = limitsFor(regionBox(walk, pins), size)
    const view = clampView(fitView(allBox(walk, pins), size), limits)
    const { x, z } = getDistrict(district).spawn
    const [mx, my] = toScreen(view, size, x, z)
    const layout = layoutPins(pins, view, size, limits, [
      [w - 66, 8, w, 196], [w - 220, h - 28, w, h], [mx - 13, my - 13, mx + 13, my + 13],
    ])
    const names = layout.filter(item => item.side).map(item => item.pin.label)
    expect(names).toEqual(expect.arrayContaining(['PORTAL', landmark]))
  })
})

describe('classify', () => {
  const rank = (cls: string, name = 'X', notable = false) => classify(cls, name, notable).rank

  it('ranks stations, parks and food centres above landmarks, and those above shops and offices', () => {
    expect(classify('railway=station', 'Raffles Place')).toEqual({ kind: 'transit', rank: 95 })
    expect(classify('amenity=food_court', 'Market Street Hawker Centre').kind).toBe('food')
    expect(classify('amenity=marketplace', 'Tanjong Pagar Market And Food Centre').kind).toBe('food')
    expect(classify('leisure=park', 'Duxton Plain Park').kind).toBe('park')
    const top = Math.min(rank('railway=station'), rank('leisure=park'), rank('amenity=food_court', 'Maxwell Food Centre'))
    const landmarks = [rank('tourism=artwork'), rank('historic=monument'), rank('building=office'), rank('railway=subway_entrance')]
    const everyday = [rank('amenity=restaurant'), rank('amenity=cafe'), rank('amenity=bar'), rank('shop=convenience'), rank('office=company'), rank('amenity=bank')]
    for (const l of landmarks) expect(l).toBeLessThan(top)
    for (const e of everyday) expect(e).toBeLessThan(Math.min(...landmarks))
  })

  it('tells a hawker centre from a coffee shop tagged as a food court', () => {
    expect(rank('amenity=food_court', 'Amoy Street Food Centre')).toBeGreaterThan(rank('amenity=food_court', 'Tong Ah Eating House'))
  })

  it('maps each tag family to its kind', () => {
    const kinds: [string, string][] = [
      ['amenity=cafe', 'cafe'], ['shop=coffee', 'cafe'], ['amenity=pub', 'bar'], ['amenity=nightclub', 'bar'], ['tourism=hotel', 'hotel'], ['tourism=hostel', 'hotel'], ['building=hotel', 'hotel'], ['tourism=zoo', 'other'],
      ['tourism=museum', 'venue'], ['amenity=place_of_worship', 'venue'], ['leisure=fitness_centre', 'venue'], ['shop=clothes', 'shop'], ['office=insurance', 'office'],
      ['tourism=artwork', 'landmark'], ['historic=memorial', 'landmark'], ['building=yes', 'landmark'], ['amenity=dentist', 'other'], ['craft=tailor', 'other'],
    ]
    for (const [cls, kind] of kinds) expect(classify(cls, 'X').kind, cls).toBe(kind)
  })

  it('ranks a place on Wikidata higher than the same class off it', () => {
    expect(rank('building=office', 'X', true)).toBeGreaterThan(rank('building=office'))
  })
})

describe('the places layer', () => {
  it('regenerates byte for byte from the committed snapshots', () => {
    const out = execFileSync('node', ['scripts/osm/build.ts', '--check'], { encoding: 'utf8' })
    expect(out).toContain('matches its snapshots')
    expect(out).not.toContain('STALE')
  }, 60_000)
})

const districts: [keyof typeof OSM_PLACES, OsmDistrict][] = [
  ['raffles', RAFFLES_OSM],
  ['marinabay', MB_OSM],
  ['tanjongpagar', TP_OSM],
]

describe.each(districts)('%s places', (id, osm) => {
  const places = placesOf(id)

  it('carries the ODbL attribution', () => {
    expect(OSM_PLACES[id].attribution).toContain('OpenStreetMap contributors')
  })

  it('keeps only names and the tags that classify a place in its snapshot', () => {
    const snap = JSON.parse(readFileSync(`scripts/osm/data/${id}.places.json`, 'utf8')) as { elements: { tags: Record<string, string> }[] }
    expect(snap.elements.length).toBeGreaterThan(50)
    for (const { tags } of snap.elements) {
      expect(tags.name).toBeTruthy()
      for (const k of Object.keys(tags)) expect(PLACE_TAGS.has(k), `${tags.name}: ${k}`).toBe(true)
    }
  })

  it('gives every place a stable id, a real name and a kind, most prominent first', () => {
    expect(places.length).toBeGreaterThan(50)
    expect(new Set(places.map((p) => p.id)).size).toBe(places.length)
    for (const p of places) {
      expect(p.id).toMatch(/^(osm:[nwr]\d+|hand:[a-z0-9-]+)$/)
      expect(p.district).toBe(id)
      expect(p.name.trim()).toBe(p.name)
      expect(p.name.length).toBeGreaterThan(0)
    }
    for (let i = 1; i < places.length; i++) expect(places[i].rank).toBeLessThanOrEqual(places[i - 1].rank)
  })

  it('puts every place inside the mapped extent', () => {
    const pts = osm.buildings.flatMap((b) => b.poly)
    const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))]
    const [z0, z1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))]
    for (const p of places) {
      expect(p.x, p.name).toBeGreaterThanOrEqual(x0)
      expect(p.x, p.name).toBeLessThanOrEqual(x1)
      expect(p.z, p.name).toBeGreaterThanOrEqual(z0)
      expect(p.z, p.name).toBeLessThanOrEqual(z1)
    }
  })

  it('shows each place once, even where OSM maps it twice', () => {
    for (const p of places)
      for (const q of places) if (p !== q && p.name === q.name) expect(Math.hypot(p.x - q.x, p.z - q.z), p.name).toBeGreaterThanOrEqual(50)
  })

  it('names places outside the walkable window too, and some inside it', () => {
    const inside = places.filter((p) => inWalk(id, p.x, p.z))
    expect(inside.length).toBeGreaterThan(0)
    expect(inside.length).toBeLessThan(places.length)
  })

  it('leaves out the portal and the names invented for signs', () => {
    const { portal, landmarks } = getDistrict(id)
    const invented = landmarks.map((l) => l.label).filter((l) => /KOPITIAM|CANTEEN|PORTAL/.test(l))
    expect(invented.length).toBeGreaterThan(0)
    for (const p of places) {
      expect(invented, p.name).not.toContain(p.name.toUpperCase())
      expect(p.name).not.toMatch(/portal/i)
      if (p.id.startsWith('hand:')) expect(Math.hypot(p.x - portal.x, p.z - portal.z), p.name).toBeGreaterThan(3)
    }
  })
})

it('offers a walk to the BNI Tower lobby under its existing map ID', () => {
  const tower = placesOf('raffles').find(p => p.id === 'osm:w106193388')
  expect(tower?.name).toBe('BNI Tower')
  const stop = approach('raffles', tower!.x, tower!.z)
  expect(stop).not.toBeNull()
  expect(Math.hypot(stop![0] - 27.3, stop![1] + 3.15)).toBeLessThan(4)
})

describe('hand-placed places', () => {
  it('puts the Raffles Place MRT exits where the 3D pavilions stand, in place of their OSM nodes', () => {
    const places = placesOf('raffles')
    for (const ref of ['A', 'B']) {
      const exits = places.filter((p) => p.name === `Raffles Place (EWL/NSL) Exit ${ref}`)
      expect(exits.map((p) => p.id)).toEqual([`hand:raffles-mrt-${ref.toLowerCase()}`])
      expect(exits[0].kind).toBe('transit')
    }
    expect(places.filter((p) => p.name === 'Raffles Place Park').map((p) => p.id)).toEqual(['hand:raffles-park'])
  })

  it('ends the walk to a Raffles Place MRT exit in front of its entrance, not beside the pavilion', () => {
    for (const pav of pavilions) {
      const exit = placesOf('raffles').find((p) => p.id === `hand:raffles-mrt-${pav.ref.toLowerCase()}`)!
      const stop = approach('raffles', exit.x, exit.z)
      expect(stop, pav.ref).not.toBeNull()
      // in the pavilion's frame: along its axis out of the entrance (the steps' side), and across it
      const dx = stop![0] - pav.x
      const dz = stop![1] - pav.z
      const along = dx * Math.sin(pav.yaw) + dz * Math.cos(pav.yaw)
      const across = dx * Math.cos(pav.yaw) - dz * Math.sin(pav.yaw)
      expect(along, pav.ref).toBeGreaterThan(9.9)
      expect(Math.abs(across), pav.ref).toBeLessThan(2.5)
    }
  })

  it('leaves no OSM exit beside a hand-placed one, even if OSM renames it', () => {
    const places = placesOf('raffles')
    for (const h of places.filter((p) => p.id.startsWith('hand:') && p.kind === 'transit'))
      for (const p of places.filter((q) => q.id.startsWith('osm:') && q.kind === 'transit')) expect(Math.hypot(p.x - h.x, p.z - h.z), `${p.name} beside ${h.name}`).toBeGreaterThan(15)
  })

  it('names the Tanjong Pagar exits by letter, so each shows', () => {
    const exits = placesOf('tanjongpagar').filter((p) => /^Tanjong Pagar \(EWL\) Exit [A-Z]$/.test(p.name))
    expect(exits.length).toBeGreaterThan(3)
  })
})

it('approaches Progress and Advancement from the park and looks towards the sculpture', () => {
  const stops = placesOf('raffles').filter(p => p.name === 'Progress and Advancement')
  expect(stops).toHaveLength(1)
  const [stop] = stops
  expect(stop.arrivalLookAt).toEqual({ x: -3.7, z: -58.8, height: 4.9 })
  // Even when FOUND fires early, leave the follow camera clear of Exit B.
  expect(stop.z - stop.arrivalLookAt!.z).toBeCloseTo(9)
  const exit = pavilions.find(p => p.ref === 'B')!
  expect(stop.z + 2.3 + 3.9).toBeLessThan(exit.z - 9.9)
  expect(approach('raffles', stop.x, stop.z)).toEqual([stop.x, stop.z])
})
